import { describe, it, expect } from 'vitest';
import { createAppState } from '../src/app-state.js';

const snap = (overrides = {}) => ({
  mode: 'live',
  headingRad: 0,
  hasLiveSample: true,
  permissionDenied: false,
  ...overrides,
});

describe('createAppState', () => {
  it('starts in AIMING mode with clean button copy, azimuth readout, and mosaic off by default', () => {
    const app = createAppState();
    const vm = app.computeView(snap({ headingRad: Math.PI / 2 }));
    expect(vm.phase).toBe('AIMING');
    expect(vm.buttonLabel).toBe('타깃 락온');
    expect(vm.primaryReadout).toBe('AZ 090°');
    expect(vm.onTarget).toBe(false);
    expect(vm.showPermissionButton).toBe(false);
    expect(vm.mosaicEnabled).toBe(false);
    expect(vm.mosaicButtonLabel).toBe('모자이크 OFF');
  });

  it('toggles mosaic state only when toggled and preserves it across lock/reset', () => {
    const app = createAppState();
    expect(app.computeView(snap()).mosaicEnabled).toBe(false);

    app.toggleMosaic();
    expect(app.computeView(snap()).mosaicEnabled).toBe(true);
    expect(app.computeView(snap()).mosaicButtonLabel).toBe('모자이크 ON');

    app.lock(0);
    expect(app.computeView(snap()).mosaicEnabled).toBe(true);
    app.toggleMosaic();
    expect(app.computeView(snap()).mosaicEnabled).toBe(false);
    app.reset();
    expect(app.computeView(snap()).mosaicEnabled).toBe(false);
  });

  it('shows iOS sensor activation pill when needs-permission and SIM badge when in sim mode', () => {
    const app = createAppState();
    const iosVm = app.computeView(snap({ mode: 'needs-permission', hasLiveSample: false }));
    expect(iosVm.showPermissionButton).toBe(true);
    expect(iosVm.sensorBadgeText).toBe('센서 활성화');

    const simVm = app.computeView(snap({ mode: 'sim', hasLiveSample: false }));
    expect(simVm.showPermissionButton).toBe(false);
    expect(simVm.sensorBadgeText).toBe('SIM MODE · DRAG');
  });

  it('locks heading, computes signed delta, highlights ON TARGET within +/-10 deg, and resets cleanly', () => {
    const app = createAppState();
    app.lock(0);

    const onTargetVm = app.computeView(snap({ headingRad: (8 * Math.PI) / 180 }));
    expect(onTargetVm.phase).toBe('LOCKED');
    expect(onTargetVm.buttonLabel).toBe('재조준');
    expect(onTargetVm.statusText).toBe('ON TARGET');
    expect(onTargetVm.onTarget).toBe(true);
    expect(onTargetVm.primaryReadout).toBe('Δ -008°');

    const offTargetVm = app.computeView(snap({ headingRad: (-45 * Math.PI) / 180 }));
    expect(offTargetVm.statusText).toBe('TARGET LOCKED');
    expect(offTargetVm.onTarget).toBe(false);
    expect(offTargetVm.primaryReadout).toBe('Δ +045°');

    app.reset();
    expect(app.computeView(snap()).phase).toBe('AIMING');
    expect(app.computeView(snap()).buttonLabel).toBe('타깃 락온');
  });

  it('ignores non-finite lock headings and stays consistent across rapid lock/reset cycles', () => {
    const app = createAppState();
    app.lock(Number.NaN);
    expect(app.getState().phase).toBe('AIMING');

    app.lock(Math.PI / 4);
    app.lock(Math.PI / 2);
    expect(app.computeView(snap({ headingRad: Math.PI / 2 })).primaryReadout).toBe('Δ 000°');
    app.reset();
    app.reset();
    expect(app.getState().phase).toBe('AIMING');
  });
});
