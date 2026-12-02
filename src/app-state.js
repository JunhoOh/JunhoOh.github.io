import { radToAzimuthDeg, shortestAngleDelta } from './orientation.js';

export const ON_TARGET_THRESHOLD_DEG = 10;

const VALID_GESTURES = new Set(['middle', 'heart']);

function pad3(value) {
  return String(Math.abs(Math.round(value))).padStart(3, '0');
}

function formatAzimuth(rad) {
  return `AZ ${pad3(radToAzimuthDeg(rad))}°`;
}

function formatSignedDelta(deltaRad) {
  const deg = Math.round((deltaRad * 180) / Math.PI);
  if (deg === 0) return 'Δ 000°';
  const sign = deg > 0 ? '+' : '-';
  return `Δ ${sign}${pad3(deg)}°`;
}

export function createAppState() {
  let phase = 'SELECT';
  let gesture = 'middle';
  let lockedHeadingRad = null;
  let rawMosaicEnabled = false;

  const selectGesture = (nextGesture) => {
    if (!VALID_GESTURES.has(nextGesture)) return;
    gesture = nextGesture;
    lockedHeadingRad = null;
    phase = 'AIMING';
  };

  const backToSelect = () => {
    phase = 'SELECT';
    lockedHeadingRad = null;
  };

  const lock = (headingRad) => {
    if (!Number.isFinite(headingRad)) return;
    lockedHeadingRad = headingRad;
    phase = 'LOCKED';
  };

  const reset = () => {
    phase = 'AIMING';
    lockedHeadingRad = null;
  };

  const toggleMosaic = () => {
    rawMosaicEnabled = !rawMosaicEnabled;
    return rawMosaicEnabled;
  };

  const getState = () => ({
    phase,
    gesture,
    lockedHeadingRad,
    mosaicEnabled: gesture === 'middle' && rawMosaicEnabled,
  });

  const computeView = (sensorSnap) => {
    const headingRad = Number.isFinite(sensorSnap?.headingRad) ? sensorSnap.headingRad : 0;
    const mode = sensorSnap?.mode ?? 'sim';
    const isHeart = gesture === 'heart';
    const showMosaicButton = !isHeart;
    const mosaicEnabled = showMosaicButton && rawMosaicEnabled;

    const showPermissionButton = mode === 'needs-permission';
    const sensorBadgeText = showPermissionButton
      ? '센서 활성화'
      : mode === 'live'
        ? 'GYRO LIVE'
        : 'SIM MODE · DRAG';
    const mosaicButtonLabel = mosaicEnabled ? '모자이크 ON' : '모자이크 OFF';

    if (phase === 'LOCKED' && lockedHeadingRad !== null) {
      const deltaRad = shortestAngleDelta(headingRad, lockedHeadingRad);
      const deltaDeg = Math.round((deltaRad * 180) / Math.PI);
      const onTarget = Math.abs(deltaDeg) <= ON_TARGET_THRESHOLD_DEG;

      return {
        phase,
        gesture,
        buttonLabel: '재조준',
        statusText: isHeart
          ? onTarget
            ? 'HEART ON TARGET'
            : 'HEART LOCKED'
          : onTarget
            ? 'ON TARGET'
            : 'TARGET LOCKED',
        primaryReadout: formatSignedDelta(deltaRad),
        secondaryReadout: `LOCK ${formatAzimuth(lockedHeadingRad)}`,
        sensorBadgeText,
        showPermissionButton,
        showMosaicButton,
        mosaicEnabled,
        mosaicButtonLabel,
        deltaRad,
        onTarget,
      };
    }

    return {
      phase,
      gesture,
      buttonLabel: isHeart ? '하트 락온' : '타깃 락온',
      statusText: isHeart ? 'HEART SCAN' : 'TGT SCAN',
      primaryReadout: formatAzimuth(headingRad),
      secondaryReadout: isHeart ? 'ALIGN HEART TARGET' : 'ALIGN CROSSHAIR',
      sensorBadgeText,
      showPermissionButton,
      showMosaicButton,
      mosaicEnabled,
      mosaicButtonLabel,
      deltaRad: 0,
      onTarget: false,
    };
  };

  return {
    getState,
    selectGesture,
    backToSelect,
    lock,
    reset,
    toggleMosaic,
    computeView,
  };
}
