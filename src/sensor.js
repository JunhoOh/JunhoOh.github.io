import { computeDevicePose, normalizeAngle } from './orientation.js';

export function createOrientationController({
  targetWindow = globalThis.window,
  dragSensitivity = 0.008,
  firstSampleTimeoutMs = 400,
  onChange = null,
} = {}) {
  let mode = 'sim';
  let headingRad = 0;
  let rollRad = 0;
  let hasLiveSample = false;
  let permissionDenied = false;
  let listening = false;
  let destroyed = false;
  let pendingPermissionPromise = null;
  let pendingSampleResolve = null;
  let pendingSampleTimer = null;

  const hasRequestPermission = () =>
    typeof targetWindow?.DeviceOrientationEvent?.requestPermission === 'function';

  const getScreenAngle = () =>
    targetWindow?.screen?.orientation?.angle ?? targetWindow?.orientation ?? 0;

  const getSnapshot = () => ({
    mode,
    headingRad,
    rollRad,
    hasLiveSample,
    permissionDenied,
  });

  const emitChange = () => {
    if (typeof onChange === 'function') {
      onChange(getSnapshot());
    }
  };

  const resolvePendingSample = () => {
    if (pendingSampleTimer !== null) {
      clearTimeout(pendingSampleTimer);
      pendingSampleTimer = null;
    }
    if (pendingSampleResolve) {
      const resolve = pendingSampleResolve;
      pendingSampleResolve = null;
      resolve();
    }
  };

  const handleOrientation = (event) => {
    if (destroyed) return;
    const { alpha, beta, gamma } = event ?? {};
    if (!Number.isFinite(alpha) || !Number.isFinite(beta) || !Number.isFinite(gamma)) {
      return;
    }
    const pose = computeDevicePose(alpha, beta, gamma, getScreenAngle());
    headingRad = pose.headingRad;
    rollRad = pose.rollRad;
    hasLiveSample = true;
    mode = 'live';
    resolvePendingSample();
    emitChange();
  };

  const attachListener = () => {
    if (listening || destroyed || typeof targetWindow?.addEventListener !== 'function') return;
    targetWindow.addEventListener('deviceorientation', handleOrientation);
    listening = true;
  };

  const waitForFirstSample = () =>
    new Promise((resolve) => {
      pendingSampleResolve = resolve;
      pendingSampleTimer = setTimeout(() => {
        pendingSampleTimer = null;
        if (pendingSampleResolve) {
          const done = pendingSampleResolve;
          pendingSampleResolve = null;
          done();
        }
      }, firstSampleTimeoutMs);
    });

  const start = () => {
    if (destroyed) return;
    if (hasRequestPermission() && !listening && !permissionDenied) {
      mode = 'needs-permission';
      emitChange();
      return;
    }
    attachListener();
    if (!hasLiveSample) {
      mode = 'sim';
    }
    emitChange();
  };

  const requestPermissionAndStart = () => {
    if (destroyed) return Promise.resolve(getSnapshot());
    if (pendingPermissionPromise) return pendingPermissionPromise;

    if (!hasRequestPermission()) {
      attachListener();
      return Promise.resolve(getSnapshot());
    }

    pendingPermissionPromise = (async () => {
      try {
        const result = await targetWindow.DeviceOrientationEvent.requestPermission();
        if (destroyed) return getSnapshot();
        if (result !== 'granted') {
          permissionDenied = true;
          mode = 'sim';
          emitChange();
          return getSnapshot();
        }
        permissionDenied = false;
        attachListener();
        if (!hasLiveSample) {
          await waitForFirstSample();
        }
        if (!destroyed && !hasLiveSample && mode === 'needs-permission') {
          mode = 'sim';
          emitChange();
        }
        return getSnapshot();
      } catch {
        if (!destroyed) {
          permissionDenied = true;
          mode = 'sim';
          emitChange();
        }
        return getSnapshot();
      } finally {
        pendingPermissionPromise = null;
      }
    })();

    return pendingPermissionPromise;
  };

  const applyDragDeltaPx = (deltaX) => {
    if (destroyed || mode === 'live' || !Number.isFinite(deltaX)) return;
    headingRad = normalizeAngle(headingRad - deltaX * dragSensitivity);
    emitChange();
  };

  const destroy = () => {
    if (destroyed) return;
    destroyed = true;
    resolvePendingSample();
    if (listening && typeof targetWindow?.removeEventListener === 'function') {
      targetWindow.removeEventListener('deviceorientation', handleOrientation);
      listening = false;
    }
  };

  return {
    start,
    requestPermissionAndStart,
    applyDragDeltaPx,
    getSnapshot,
    destroy,
  };
}
