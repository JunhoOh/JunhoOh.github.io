import { describe, it, expect } from 'vitest';
import {
  CHAMBER_GESTURES,
  CHAMBER_STEP_RAD,
  wrapAngleDelta,
  getChamberIndexForAngle,
  getGestureForAngle,
  getNearestSnapAngle,
  getTargetAngleForChamber,
  projectFlickSnapAngle,
} from '../src/revolver.js';

describe('revolver wheel math', () => {
  it('arranges 8 chambers (45 deg apart) repeating heart, good, gun, middle twice', () => {
    expect(CHAMBER_GESTURES).toEqual([
      'heart',
      'good',
      'gun',
      'middle',
      'heart',
      'good',
      'gun',
      'middle',
    ]);
    expect(CHAMBER_STEP_RAD).toBeCloseTo(Math.PI / 4, 6);
  });

  it('wraps pointer angle deltas smoothly across the +-PI branch cut at 9 o clock', () => {
    const ccwDelta = wrapAngleDelta(-3.0, 3.0);
    expect(ccwDelta).toBeCloseTo(6.0 - Math.PI * 2, 5);
    expect(ccwDelta).toBeLessThan(0);

    const cwDelta = wrapAngleDelta(3.0, -3.0);
    expect(cwDelta).toBeCloseTo(Math.PI * 2 - 6.0, 5);
    expect(cwDelta).toBeGreaterThan(0);
  });

  it('maps wheel angle to active 9-o-clock chamber index and gesture across negative and multi-turn rotations', () => {
    expect(getChamberIndexForAngle(0)).toBe(0);
    expect(getGestureForAngle(0)).toBe('heart');

    expect(getChamberIndexForAngle(-CHAMBER_STEP_RAD)).toBe(1);
    expect(getGestureForAngle(-CHAMBER_STEP_RAD)).toBe('good');

    expect(getChamberIndexForAngle(-2 * CHAMBER_STEP_RAD)).toBe(2);
    expect(getGestureForAngle(-2 * CHAMBER_STEP_RAD)).toBe('gun');

    expect(getChamberIndexForAngle(-3 * CHAMBER_STEP_RAD)).toBe(3);
    expect(getGestureForAngle(-3 * CHAMBER_STEP_RAD)).toBe('middle');

    expect(getChamberIndexForAngle(CHAMBER_STEP_RAD)).toBe(7);
    expect(getGestureForAngle(CHAMBER_STEP_RAD)).toBe('middle');

    // Multi-turn stability (3 full spins + 2 steps CCW -> chamber 2 = gun)
    expect(getChamberIndexForAngle(-(26 * CHAMBER_STEP_RAD))).toBe(2);
  });

  it('snaps to nearest 45-degree detent and chooses shortest rotation to a tapped chamber', () => {
    expect(getNearestSnapAngle(-0.2)).toBeCloseTo(0, 6);
    expect(getNearestSnapAngle(-0.6)).toBeCloseTo(-CHAMBER_STEP_RAD, 6);
    expect(getNearestSnapAngle(0.6)).toBeCloseTo(CHAMBER_STEP_RAD, 6);

    expect(getTargetAngleForChamber(0, 1)).toBeCloseTo(-CHAMBER_STEP_RAD, 6);
    expect(getTargetAngleForChamber(0, 7)).toBeCloseTo(CHAMBER_STEP_RAD, 6);
    const afterTwoTurns = -2 * Math.PI * 2;
    expect(getTargetAngleForChamber(afterTwoTurns, 2)).toBeCloseTo(
      afterTwoTurns - 2 * CHAMBER_STEP_RAD,
      6,
    );
  });

  it('projects flick velocity into bounded multi-chamber snap detents', () => {
    expect(projectFlickSnapAngle(-0.1, 0)).toBeCloseTo(0, 6);
    const flicked = projectFlickSnapAngle(0, -10);
    expect(flicked).toBeLessThanOrEqual(-CHAMBER_STEP_RAD);
    expect(flicked).toBeGreaterThanOrEqual(-3 * CHAMBER_STEP_RAD);
    expect(Math.abs(flicked / CHAMBER_STEP_RAD - Math.round(flicked / CHAMBER_STEP_RAD))).toBeLessThan(1e-6);
  });
});
