import { radToAzimuthDeg, shortestAngleDelta } from './orientation.js';

export const ON_TARGET_THRESHOLD_DEG = 10;

const GESTURE_COPY = {
  middle: {
    buttonLabel: '타깃 락온',
    scanStatus: 'TGT SCAN',
    alignText: 'ALIGN CROSSHAIR',
    lockedStatus: 'TARGET LOCKED',
    onTargetStatus: 'ON TARGET',
  },
  heart: {
    buttonLabel: '하트 락온',
    scanStatus: 'HEART SCAN',
    alignText: 'ALIGN HEART TARGET',
    lockedStatus: 'HEART LOCKED',
    onTargetStatus: 'HEART ON TARGET',
  },
  good: {
    buttonLabel: '굿 락온',
    scanStatus: 'GOOD SCAN',
    alignText: 'ALIGN GOOD TARGET',
    lockedStatus: 'GOOD LOCKED',
    onTargetStatus: 'GOOD ON TARGET',
  },
  gun: {
    buttonLabel: '빵야 락온',
    scanStatus: 'GUN SCAN',
    alignText: 'ALIGN GUN TARGET',
    lockedStatus: 'GUN LOCKED',
    onTargetStatus: 'GUN ON TARGET',
  },
  v: {
    buttonLabel: '브이 락온',
    scanStatus: 'V SCAN',
    alignText: 'ALIGN V TARGET',
    lockedStatus: 'V LOCKED',
    onTargetStatus: 'V ON TARGET',
  },
  scissors: {
    buttonLabel: '가위 락온',
    scanStatus: 'SCISSORS SCAN',
    alignText: 'ALIGN SCISSORS TARGET',
    lockedStatus: 'SCISSORS LOCKED',
    onTargetStatus: 'SCISSORS ON TARGET',
  },
  rock: {
    buttonLabel: '바위 락온',
    scanStatus: 'ROCK SCAN',
    alignText: 'ALIGN ROCK TARGET',
    lockedStatus: 'ROCK LOCKED',
    onTargetStatus: 'ROCK ON TARGET',
  },
  paper: {
    buttonLabel: '보 락온',
    scanStatus: 'PAPER SCAN',
    alignText: 'ALIGN PAPER TARGET',
    lockedStatus: 'PAPER LOCKED',
    onTargetStatus: 'PAPER ON TARGET',
  },
};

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
    if (!Object.hasOwn(GESTURE_COPY, nextGesture)) return;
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
    const copy = GESTURE_COPY[gesture] ?? GESTURE_COPY.middle;
    const showMosaicButton = gesture === 'middle';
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
        statusText: onTarget ? copy.onTargetStatus : copy.lockedStatus,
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
      buttonLabel: copy.buttonLabel,
      statusText: copy.scanStatus,
      primaryReadout: formatAzimuth(headingRad),
      secondaryReadout: copy.alignText,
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
