import { Euler, MathUtils, Quaternion, Vector3 } from 'three';

const TWO_PI = Math.PI * 2;
const Y_AXIS = new Vector3(0, 1, 0);
const Z_AXIS = new Vector3(0, 0, 1);
const Q1_NEG_90_X = new Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2);

const _euler = new Euler();
const _q0 = new Quaternion();
const _qScratch = new Quaternion();
const _qWorldTarget = new Quaternion();
const _back = new Vector3();
const _top = new Vector3();
const _right = new Vector3();

/**
 * Converts W3C DeviceOrientationEvent Euler angles (deg) and screen rotation (deg)
 * into a Three.js world-frame quaternion (Y-up, phone back looking along -Z when upright).
 */
export function computeDeviceQuaternion(
  alphaDeg,
  betaDeg,
  gammaDeg,
  screenAngleDeg = 0,
  target = new Quaternion(),
) {
  const alpha = MathUtils.degToRad(alphaDeg);
  const beta = MathUtils.degToRad(betaDeg);
  const gamma = MathUtils.degToRad(gammaDeg);
  const screenRad = MathUtils.degToRad(screenAngleDeg);

  _euler.set(beta, alpha, -gamma, 'YXZ');
  target.setFromEuler(_euler);
  target.multiply(Q1_NEG_90_X);
  target.multiply(_q0.setFromAxisAngle(Z_AXIS, -screenRad));
  return target;
}

/**
 * Computes continuous horizontal heading in radians (-PI, PI] (0 = North/-Z, +PI/2 = East/+X)
 * and gravity-aligned counter-roll in radians so the 3D model stays level even when the phone twists.
 */
export function computeDevicePose(alphaDeg, betaDeg, gammaDeg, screenAngleDeg = 0) {
  computeDeviceQuaternion(alphaDeg, betaDeg, gammaDeg, screenAngleDeg, _qScratch);
  _back.set(0, 0, -1).applyQuaternion(_qScratch);
  _top.set(0, 1, 0).applyQuaternion(_qScratch);
  _right.set(1, 0, 0).applyQuaternion(_qScratch);

  // Blend top-of-phone horizontal direction as the phone tilts away from vertical (beta = 90 deg).
  const s = -_back.y;
  const dirX = _back.x + s * _top.x;
  const dirZ = _back.z + s * _top.z;
  const headingRad = normalizeAngle(Math.atan2(dirX, -dirZ));

  // Screen roll fades smoothly to 0 when laid flat so gravity projection never jitters on a table.
  const uprightMag = Math.hypot(_right.y, _top.y);
  const rollWeight = Math.min(1, uprightMag / 0.35);
  const rawRoll = uprightMag > 1e-4 ? Math.atan2(-_right.y, _top.y) : 0;
  const rollRad = normalizeAngle(rawRoll * rollWeight);

  return { headingRad, rollRad, quaternion: _qScratch.clone() };
}

/**
 * Builds a simulated device world-frame quaternion matching computeDeviceQuaternion()
 * for desktop drag testing (headingRad = clockwise yaw, pitchRad = upward tilt from upright).
 */
export function computeSimDeviceQuaternion(headingRad, pitchRad = 0, target = new Quaternion()) {
  _euler.set(pitchRad, -headingRad, 0, 'YXZ');
  return target.setFromEuler(_euler);
}

/**
 * Computes the 3D orientation of a gravity-upright target facing lockedHeadingRad
 * as seen from the phone's current 3D pose (full yaw + pitch + roll, zero gimbal lock).
 */
export function computeTargetRelativeQuaternion(
  deviceQuaternion,
  lockedHeadingRad,
  target = new Quaternion(),
) {
  _qWorldTarget.setFromAxisAngle(Y_AXIS, -lockedHeadingRad);
  return target.copy(deviceQuaternion).invert().multiply(_qWorldTarget);
}

export function computeHeadingFromOrientation(
  alphaDeg,
  betaDeg,
  gammaDeg,
  screenAngleDeg = 0,
) {
  return computeDevicePose(alphaDeg, betaDeg, gammaDeg, screenAngleDeg).headingRad;
}

export function normalizeAngle(radians) {
  let a = (((radians + Math.PI) % TWO_PI) + TWO_PI) % TWO_PI - Math.PI;
  if (a <= -Math.PI) a += TWO_PI;
  return a === 0 ? 0 : a;
}

export function shortestAngleDelta(fromRad, toRad) {
  return normalizeAngle(toRad - fromRad);
}

export function lerpAngle(currentRad, targetRad, alpha) {
  const t = Math.max(0, Math.min(1, alpha));
  return normalizeAngle(currentRad + shortestAngleDelta(currentRad, targetRad) * t);
}

export function radToAzimuthDeg(radians) {
  const deg = Math.round((radians * 180) / Math.PI);
  return ((deg % 360) + 360) % 360;
}
