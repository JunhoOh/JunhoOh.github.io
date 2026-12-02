import { describe, it, expect, vi } from 'vitest';
import { createOrientationController } from '../src/sensor.js';

function createMockWindow({ requestPermission } = {}) {
  const listeners = new Map();
  return {
    listeners,
    screen: { orientation: { angle: 0 } },
    DeviceOrientationEvent: requestPermission ? { requestPermission } : {},
    addEventListener: vi.fn((type, fn) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    }),
    removeEventListener: vi.fn((type, fn) => listeners.get(type)?.delete(fn)),
    emit(type, payload) {
      for (const fn of listeners.get(type) ?? []) fn(payload);
    },
  };
}

describe('createOrientationController', () => {
  it('ignores null/NaN deviceorientation samples and stays in sim mode until valid sample', () => {
    const win = createMockWindow();
    const ctrl = createOrientationController({ targetWindow: win });
    ctrl.start();
    expect(ctrl.getSnapshot().mode).toBe('sim');

    win.emit('deviceorientation', { alpha: null, beta: null, gamma: null });
    expect(ctrl.getSnapshot().mode).toBe('sim');
    expect(Number.isFinite(ctrl.getSnapshot().headingRad)).toBe(true);

    win.emit('deviceorientation', { alpha: 270, beta: 90, gamma: 0 });
    expect(ctrl.getSnapshot().mode).toBe('live');
    expect(ctrl.getSnapshot().headingRad).toBeCloseTo(Math.PI / 2, 3);
    expect(ctrl.getSnapshot().rollRad).toBeCloseTo(0, 3);

    win.emit('deviceorientation', { alpha: 270, beta: 60, gamma: 90 });
    expect(ctrl.getSnapshot().headingRad).toBeCloseTo(0, 3);
    expect(ctrl.getSnapshot().rollRad).toBeCloseTo(Math.PI / 6, 3);
  });

  it('requires permission on iOS, transitions to live on grant+sample, and deduplicates listeners', async () => {
    const requestPermission = vi.fn().mockResolvedValue('granted');
    const win = createMockWindow({ requestPermission });
    const ctrl = createOrientationController({ targetWindow: win, firstSampleTimeoutMs: 50 });
    ctrl.start();
    expect(ctrl.getSnapshot().mode).toBe('needs-permission');
    expect(win.addEventListener).not.toHaveBeenCalled();

    const p1 = ctrl.requestPermissionAndStart();
    const p2 = ctrl.requestPermissionAndStart();
    setTimeout(() => win.emit('deviceorientation', { alpha: 90, beta: 90, gamma: 0 }), 5);
    const [s1, s2] = await Promise.all([p1, p2]);

    expect(requestPermission).toHaveBeenCalledTimes(1);
    expect(win.addEventListener).toHaveBeenCalledTimes(1);
    expect(s1.mode).toBe('live');
    expect(s2.headingRad).toBeCloseTo(-Math.PI / 2, 3);
  });

  it('falls back safely to sim mode when iOS permission is denied, throws, or yields no sample', async () => {
    const deniedWin = createMockWindow({ requestPermission: vi.fn().mockResolvedValue('denied') });
    const c1 = createOrientationController({ targetWindow: deniedWin, firstSampleTimeoutMs: 20 });
    c1.start();
    const s1 = await c1.requestPermissionAndStart();
    expect(s1.mode).toBe('sim');
    expect(s1.permissionDenied).toBe(true);

    const throwWin = createMockWindow({ requestPermission: vi.fn().mockRejectedValue(new Error('not gesture')) });
    const c2 = createOrientationController({ targetWindow: throwWin, firstSampleTimeoutMs: 20 });
    c2.start();
    const s2 = await c2.requestPermissionAndStart();
    expect(s2.mode).toBe('sim');
    expect(s2.permissionDenied).toBe(true);

    const silentWin = createMockWindow({ requestPermission: vi.fn().mockResolvedValue('granted') });
    const c3 = createOrientationController({ targetWindow: silentWin, firstSampleTimeoutMs: 20 });
    c3.start();
    const s3 = await c3.requestPermissionAndStart();
    expect(s3.mode).toBe('sim');
    expect(s3.permissionDenied).toBe(false);
  });

  it('applies drag delta in sim/needs-permission modes, ignores drag in live mode, and cleans up on destroy', () => {
    const win = createMockWindow();
    const ctrl = createOrientationController({ targetWindow: win, dragSensitivity: 0.01 });
    ctrl.start();
    ctrl.start();
    expect(win.addEventListener).toHaveBeenCalledTimes(1);

    ctrl.applyDragDeltaPx(100, 50);
    expect(ctrl.getSnapshot().headingRad).toBeCloseTo(-1, 5);
    expect(ctrl.getSnapshot().pitchRad).toBeCloseTo(0.5, 5);
    expect(ctrl.getSnapshot().deviceQuaternion).toBeTruthy();

    win.emit('deviceorientation', { alpha: 0, beta: 90, gamma: 0 });
    ctrl.applyDragDeltaPx(100, 50);
    expect(ctrl.getSnapshot().headingRad).toBeCloseTo(0, 5);

    ctrl.destroy();
    expect(win.removeEventListener).toHaveBeenCalledTimes(1);
    expect(win.listeners.get('deviceorientation').size).toBe(0);
  });
});
