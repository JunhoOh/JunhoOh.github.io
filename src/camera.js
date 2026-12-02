function stopStream(stream) {
  if (!stream || typeof stream.getTracks !== 'function') return;
  for (const track of stream.getTracks()) {
    track.stop?.();
  }
}

export function createCameraController({
  mediaDevices = globalThis.navigator?.mediaDevices ?? null,
  videoEl = null,
  onChange = null,
} = {}) {
  let active = false;
  let status = 'off';
  let stream = null;
  let pendingStart = null;
  let destroyed = false;

  const getSnapshot = () => ({ active, status });

  const emitChange = () => {
    if (typeof onChange === 'function') {
      onChange(getSnapshot());
    }
  };

  const stop = () => {
    stopStream(stream);
    stream = null;
    if (videoEl) {
      videoEl.srcObject = null;
    }
    active = false;
    status = 'off';
    emitChange();
    return getSnapshot();
  };

  const start = () => {
    if (destroyed) return Promise.resolve(getSnapshot());
    if (active) return Promise.resolve(getSnapshot());
    if (pendingStart) return pendingStart;

    if (typeof mediaDevices?.getUserMedia !== 'function') {
      active = false;
      status = 'unsupported';
      emitChange();
      return Promise.resolve(getSnapshot());
    }

    status = 'starting';
    emitChange();

    pendingStart = (async () => {
      try {
        const nextStream = await mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (destroyed) {
          stopStream(nextStream);
          return getSnapshot();
        }
        stream = nextStream;
        if (videoEl) {
          videoEl.srcObject = nextStream;
          await videoEl.play?.();
        }
        active = true;
        status = 'on';
        emitChange();
        return getSnapshot();
      } catch {
        stopStream(stream);
        stream = null;
        if (!destroyed) {
          active = false;
          status = 'denied';
          emitChange();
        }
        return getSnapshot();
      } finally {
        pendingStart = null;
      }
    })();

    return pendingStart;
  };

  const toggle = () => {
    if (active) {
      return Promise.resolve(stop());
    }
    return start();
  };

  const destroy = () => {
    if (destroyed) return;
    destroyed = true;
    stopStream(stream);
    stream = null;
    if (videoEl) {
      videoEl.srcObject = null;
    }
    active = false;
    status = 'off';
  };

  return {
    start,
    stop,
    toggle,
    getSnapshot,
    destroy,
  };
}
