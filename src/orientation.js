import { Euler, MathUtils, Quaternion, Vector3 } from 'three';

const TWO_PI = Math.PI * 2;
const Z_AXIS = new Vector3(0, 0, 1);
const Q1_NEG_90_X = new Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2);

const _euler = new Euler();
const _q0 = new Quaternion();
const _qScratch = new Quaternion();
const _back = new Vector3();
const _top = new Vector3();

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
 * without gimbal lock across upright (90 deg), angled (45 deg), flat (0 deg), and upward holds.
 */
export function computeHeadingFromOrientation(
  alphaDeg,
  betaDeg,
  gammaDeg,
  screenAngleDeg = 0,
) {
  computeDeviceQuaternion(alphaDeg, betaDeg, gammaDeg, screenAngleDeg, _qScratch);
  _back.set(0, 0, -1).applyQuaternion(_qScratch);
  _top.set(0, 1, 0).applyQuaternion(_qScratch);

  // Blend top-of-phone horizontal direction as the phone tilts away from vertical (beta = 90 deg).
  const s = -_back.y;
  const dirX = _back.x + s * _top.x;
  const dirZ = _back.z + s * _top.z;
  return normalizeAngle(Math.atan2(dirX, -dirZ));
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
