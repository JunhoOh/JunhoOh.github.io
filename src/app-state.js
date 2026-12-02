import { radToAzimuthDeg, shortestAngleDelta } from './orientation.js';

export const ON_TARGET_THRESHOLD_DEG = 10;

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
  let phase = 'AIMING';
  let lockedHeadingRad = null;

  const lock = (headingRad) => {
    if (!Number.isFinite(headingRad)) return;
    lockedHeadingRad = headingRad;
    phase = 'LOCKED';
  };

  const reset = () => {
    phase = 'AIMING';
    lockedHeadingRad = null;
  };

  const getState = () => ({
    phase,
    lockedHeadingRad,
  });

  const computeView = (sensorSnap) => {
    const headingRad = Number.isFinite(sensorSnap?.headingRad) ? sensorSnap.headingRad : 0;
    const mode = sensorSnap?.mode ?? 'sim';

    const showPermissionButton = mode === 'needs-permission';
    const sensorBadgeText = showPermissionButton
      ? '센서 활성화'
      : mode === 'live'
        ? 'GYRO LIVE'
        : 'SIM MODE · DRAG';

    if (phase === 'LOCKED' && lockedHeadingRad !== null) {
      const deltaRad = shortestAngleDelta(headingRad, lockedHeadingRad);
      const deltaDeg = Math.round((deltaRad * 180) / Math.PI);
      const onTarget = Math.abs(deltaDeg) <= ON_TARGET_THRESHOLD_DEG;

      return {
        phase,
        buttonLabel: '재조준',
        statusText: onTarget ? 'ON TARGET' : 'TARGET LOCKED',
        primaryReadout: formatSignedDelta(deltaRad),
        secondaryReadout: `LOCK ${formatAzimuth(lockedHeadingRad)}`,
        sensorBadgeText,
        showPermissionButton,
        deltaRad,
        onTarget,
      };
    }

    return {
      phase: 'AIMING',
      buttonLabel: 'ㅄ 확정',
      statusText: 'TGT SCAN',
      primaryReadout: formatAzimuth(headingRad),
      secondaryReadout: 'ALIGN CROSSHAIR',
      sensorBadgeText,
      showPermissionButton,
      deltaRad: 0,
      onTarget: false,
    };
  };

  return {
    getState,
    lock,
    reset,
    computeView,
  };
}
