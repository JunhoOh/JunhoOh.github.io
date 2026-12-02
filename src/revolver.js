export const CHAMBER_GESTURES = [
  'heart',
  'good',
  'gun',
  'middle',
  'heart',
  'good',
  'gun',
  'middle',
];
export const CHAMBER_COUNT = CHAMBER_GESTURES.length;
export const CHAMBER_STEP_RAD = (Math.PI * 2) / CHAMBER_COUNT;

const TWO_PI = Math.PI * 2;
const MAX_FLICK_STEPS = 2.6;

function positiveMod(n, m) {
  return ((n % m) + m) % m;
}

/**
 * Shortest signed angular delta from prevRad to nextRad in (-PI, PI].
 * Handles the +-PI branch cut smoothly at 9 o'clock.
 */
export function wrapAngleDelta(prevRad, nextRad) {
  let diff = (nextRad - prevRad) % TWO_PI;
  if (diff > Math.PI) diff -= TWO_PI;
  if (diff <= -Math.PI) diff += TWO_PI;
  return diff;
}

/**
 * Active 9-o'clock chamber index (0..5) for a continuous wheel angle.
 * Chamber i rests at angle PI + i * CHAMBER_STEP_RAD, so it reaches PI at angle = -i * CHAMBER_STEP_RAD.
 */
export function getChamberIndexForAngle(wheelAngleRad) {
  const stepIndex = Math.round(-wheelAngleRad / CHAMBER_STEP_RAD);
  return positiveMod(stepIndex, CHAMBER_COUNT);
}

export function getGestureForAngle(wheelAngleRad) {
  return CHAMBER_GESTURES[getChamberIndexForAngle(wheelAngleRad)];
}

export function getNearestSnapAngle(wheelAngleRad) {
  return Math.round(wheelAngleRad / CHAMBER_STEP_RAD) * CHAMBER_STEP_RAD;
}

/**
 * Shortest continuous target wheel angle that places chamberIndex at 9 o'clock.
 */
export function getTargetAngleForChamber(currentAngleRad, chamberIndex) {
  const currentIdx = getChamberIndexForAngle(currentAngleRad);
  let stepDelta = positiveMod(chamberIndex - currentIdx, CHAMBER_COUNT);
  if (stepDelta > CHAMBER_COUNT / 2) {
    stepDelta -= CHAMBER_COUNT;
  }
  const snappedBase = getNearestSnapAngle(currentAngleRad);
  return snappedBase - stepDelta * CHAMBER_STEP_RAD;
}

/**
 * Projects angular release velocity (rad/s) into the nearest bounded chamber detent.
 */
export function projectFlickSnapAngle(currentAngleRad, angularVelocityRadPerSec) {
  const rawCarry = angularVelocityRadPerSec * 0.16;
  const maxCarry = MAX_FLICK_STEPS * CHAMBER_STEP_RAD;
  const clampedCarry = Math.max(-maxCarry, Math.min(maxCarry, rawCarry));
  return getNearestSnapAngle(currentAngleRad + clampedCarry);
}
