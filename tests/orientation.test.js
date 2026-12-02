import { describe, it, expect } from 'vitest';
import {
  computeDevicePose,
  computeHeadingFromOrientation,
  normalizeAngle,
  shortestAngleDelta,
  lerpAngle,
  radToAzimuthDeg,
} from '../src/orientation.js';

const deg = (r) => (r * 180) / Math.PI;

describe('orientation math', () => {
  it('computes 0 deg North across upright, 45-deg, flat, and upward-tilted holds', () => {
    expect(deg(computeHeadingFromOrientation(0, 90, 0))).toBeCloseTo(0, 3);
    expect(deg(computeHeadingFromOrientation(0, 45, 0))).toBeCloseTo(0, 3);
    expect(deg(computeHeadingFromOrientation(0, 0, 0))).toBeCloseTo(0, 3);
    expect(deg(computeHeadingFromOrientation(0, 135, 0))).toBeCloseTo(0, 3);
  });

  it('tracks clockwise heading: East=+90, South=180, West=-90', () => {
    expect(deg(computeHeadingFromOrientation(270, 90, 0))).toBeCloseTo(90, 3);
    expect(Math.abs(deg(computeHeadingFromOrientation(180, 90, 0)))).toBeCloseTo(180, 3);
    expect(deg(computeHeadingFromOrientation(90, 90, 0))).toBeCloseTo(-90, 3);
  });

  it('handles upright W3C gamma yaw (-30 deg) and upright physical sideways roll (0 deg)', () => {
    expect(deg(computeHeadingFromOrientation(0, 90, 30))).toBeCloseTo(-30, 3);
    expect(deg(computeHeadingFromOrientation(270, 60, 90))).toBeCloseTo(0, 3);
  });

  it('stays continuous across beta=89..91 without 180-deg flip', () => {
    const h89 = deg(computeHeadingFromOrientation(10, 89, 5));
    const h90 = deg(computeHeadingFromOrientation(10, 90, 5));
    const h91 = deg(computeHeadingFromOrientation(10, 91, 5));
    expect(Math.abs(h90 - h89)).toBeLessThan(2);
    expect(Math.abs(h91 - h90)).toBeLessThan(2);
  });

  it('compensates screen rotation and treats 270 deg identically to -90 deg', () => {
    const h90 = computeHeadingFromOrientation(0, 0, 0, 90);
    const h270 = computeHeadingFromOrientation(0, 0, 0, 270);
    const hNeg90 = computeHeadingFromOrientation(0, 0, 0, -90);
    expect(deg(h90)).toBeCloseTo(90, 3);
    expect(deg(h270)).toBeCloseTo(-90, 3);
    expect(deg(h270)).toBeCloseTo(deg(hNeg90), 5);
  });

  it('wraps angles, takes shortest arc across +/-180, and clamps lerp alpha', () => {
    expect(deg(normalizeAngle((190 * Math.PI) / 180))).toBeCloseTo(-170, 5);
    expect(deg(shortestAngleDelta((175 * Math.PI) / 180, (-175 * Math.PI) / 180))).toBeCloseTo(10, 5);
    expect(deg(lerpAngle((175 * Math.PI) / 180, (-175 * Math.PI) / 180, 0.5))).toBeCloseTo(180, 4);
    expect(deg(lerpAngle(0, Math.PI / 2, 5))).toBeCloseTo(90, 5);
    expect(deg(lerpAngle(0, Math.PI / 2, -2))).toBeCloseTo(0, 5);
  });

  it('formats azimuth degrees into [0, 359]', () => {
    expect(radToAzimuthDeg(0)).toBe(0);
    expect(radToAzimuthDeg(Math.PI / 2)).toBe(90);
    expect(radToAzimuthDeg(-Math.PI / 2)).toBe(270);
    expect(radToAzimuthDeg(-0.0001)).toBe(0);
  });

  it('computes gravity-aligned screen roll compensation when twisted upright and fades to 0 when flat', () => {
    const upright = computeDevicePose(0, 90, 0);
    expect(deg(upright.headingRad)).toBeCloseTo(0, 3);
    expect(deg(upright.rollRad)).toBeCloseTo(0, 3);

    // Upright facing North rolled 30 deg clockwise -> +30 deg counter-roll keeps 3D hand vertical
    const rolledCw = computeDevicePose(270, 60, 90);
    expect(deg(rolledCw.headingRad)).toBeCloseTo(0, 3);
    expect(deg(rolledCw.rollRad)).toBeCloseTo(30, 3);

    // Flat on table -> roll eases cleanly to 0 without NaN
    const flat = computeDevicePose(0, 0, 0);
    expect(deg(flat.headingRad)).toBeCloseTo(0, 3);
    expect(flat.rollRad).toBe(0);
  });
});
