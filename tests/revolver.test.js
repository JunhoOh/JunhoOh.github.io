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
  it('arranges 6 chambers (60 deg apart) repeating heart, good, middle twice', () => {
    expect(CHAMBER_GESTURES).toEqual(['heart', 'good', 'middle', 'heart', 'good', 'middle']);
    expect(CHAMBER_STEP_RAD).toBeCloseTo(Math.PI / 3, 6);
  });

  it('wraps pointer angle deltas smoothly across the +-PI branch cut at 9 o clock', () => {
    // Dragging CCW across 9 o'clock: -3.0 rad (above 9) -> +3.0 rad (below 9) is a small negative CCW step
    const ccwDelta = wrapAngleDelta(-3.0, 3.0);
    expect(ccwDelta).toBeCloseTo(6.0 - Math.PI * 2, 5);
    expect(ccwDelta).toBeLessThan(0);

    // Dragging CW across 9 o'clock: +3.0 rad -> -3.0 rad is a small positive CW step
    const cwDelta = wrapAngleDelta(3.0, -3.0);
    expect(cwDelta).toBeCloseTo(Math.PI * 2 - 6.0, 5);
    expect(cwDelta).toBeGreaterThan(0);
  });

  it('maps wheel angle to active 9-o-clock chamber index and gesture across negative and multi-turn rotations', () => {
    expect(getChamberIndexForAngle(0)).toBe(0);
    expect(getGestureForAngle(0)).toBe('heart');

    // Rotating CCW by 60 deg (-PI/3) brings chamber 1 (at 11 o'clock, 240 deg) down into 9 o'clock (180 deg)
    expect(getChamberIndexForAngle(-CHAMBER_STEP_RAD)).toBe(1);
    expect(getGestureForAngle(-CHAMBER_STEP_RAD)).toBe('good');

    // Another 60 deg CCW brings chamber 2 into 9 o'clock
    expect(getChamberIndexForAngle(-2 * CHAMBER_STEP_RAD)).toBe(2);
    expect(getGestureForAngle(-2 * CHAMBER_STEP_RAD)).toBe('middle');

    // Rotating CW by 60 deg (+PI/3) brings chamber 5 (at 7 o'clock, 120 deg) up into 9 o'clock
    expect(getChamberIndexForAngle(CHAMBER_STEP_RAD)).toBe(5);
    expect(getGestureForAngle(CHAMBER_STEP_RAD)).toBe('middle');

    // Multi-turn stability (3 full spins + 1 step CCW -> chamber 1)
    expect(getChamberIndexForAngle(-(19 * CHAMBER_STEP_RAD))).toBe(1);
  });

  it('snaps to nearest 60-degree detent and chooses shortest rotation to a tapped chamber', () => {
    expect(getNearestSnapAngle(-0.2)).toBeCloseTo(0, 6);
    expect(getNearestSnapAngle(-0.7)).toBeCloseTo(-CHAMBER_STEP_RAD, 6);
    expect(getNearestSnapAngle(0.7)).toBeCloseTo(CHAMBER_STEP_RAD, 6);

    // Currently snapped at 0 (chamber 0). Tapping chamber 1 (at 11 o'clock) rotates -60 deg CCW.
    expect(getTargetAngleForChamber(0, 1)).toBeCloseTo(-CHAMBER_STEP_RAD, 6);
    // Tapping chamber 5 (at 7 o'clock) rotates +60 deg CW (not -300 deg!).
    expect(getTargetAngleForChamber(0, 5)).toBeCloseTo(CHAMBER_STEP_RAD, 6);
    // Works after multiple accumulated turns too
    const afterTwoTurns = -2 * Math.PI * 2;
    expect(getTargetAngleForChamber(afterTwoTurns, 1)).toBeCloseTo(afterTwoTurns - CHAMBER_STEP_RAD, 6);
  });

  it('projects flick velocity into bounded multi-chamber snap detents', () => {
    // Small drift without flick snaps to nearest detent
    expect(projectFlickSnapAngle(-0.1, 0)).toBeCloseTo(0, 6);
    // Fast CCW flick advances at least one chamber, clamped to avoid runaway spin
    const flicked = projectFlickSnapAngle(0, -10);
    expect(flicked).toBeLessThanOrEqual(-CHAMBER_STEP_RAD);
    expect(flicked).toBeGreaterThanOrEqual(-3 * CHAMBER_STEP_RAD);
    expect(Math.abs(flicked / CHAMBER_STEP_RAD - Math.round(flicked / CHAMBER_STEP_RAD))).toBeLessThan(1e-6);
  });
});
