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
  it('starts in SELECT phase before a gesture is chosen', () => {
    const app = createAppState();
    const vm = app.computeView(snap());
    expect(vm.phase).toBe('SELECT');
    expect(vm.gesture).toBe('middle');
    expect(vm.mosaicEnabled).toBe(false);
  });

  it('transitions SELECT -> AIMING -> LOCKED -> AIMING -> SELECT for middle finger mode', () => {
    const app = createAppState();
    app.selectGesture('middle');

    const aimVm = app.computeView(snap({ headingRad: Math.PI / 2 }));
    expect(aimVm.phase).toBe('AIMING');
    expect(aimVm.gesture).toBe('middle');
    expect(aimVm.buttonLabel).toBe('타깃 락온');
    expect(aimVm.primaryReadout).toBe('AZ 090°');
    expect(aimVm.showMosaicButton).toBe(true);
    expect(aimVm.mosaicEnabled).toBe(false);
    expect(aimVm.mosaicButtonLabel).toBe('모자이크 OFF');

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

    app.backToSelect();
    expect(app.computeView(snap()).phase).toBe('SELECT');
  });

  it('supports finger-heart mode with heart copy and disables mosaic button/effect', () => {
    const app = createAppState();
    app.selectGesture('middle');
    app.toggleMosaic();
    expect(app.computeView(snap()).mosaicEnabled).toBe(true);

    app.selectGesture('heart');
    const aimVm = app.computeView(snap());
    expect(aimVm.phase).toBe('AIMING');
    expect(aimVm.gesture).toBe('heart');
    expect(aimVm.buttonLabel).toBe('하트 락온');
    expect(aimVm.statusText).toBe('HEART SCAN');
    expect(aimVm.showMosaicButton).toBe(false);
    expect(aimVm.mosaicEnabled).toBe(false);

    app.lock(0);
    const lockedVm = app.computeView(snap({ headingRad: 0 }));
    expect(lockedVm.phase).toBe('LOCKED');
    expect(lockedVm.statusText).toBe('HEART ON TARGET');
    expect(lockedVm.buttonLabel).toBe('재조준');
  });

  it('supports thumbs-up (good) mode with good copy and disables mosaic button/effect', () => {
    const app = createAppState();
    app.selectGesture('middle');
    app.toggleMosaic();
    expect(app.computeView(snap()).mosaicEnabled).toBe(true);

    app.selectGesture('good');
    const aimVm = app.computeView(snap());
    expect(aimVm.phase).toBe('AIMING');
    expect(aimVm.gesture).toBe('good');
    expect(aimVm.buttonLabel).toBe('굿 락온');
    expect(aimVm.statusText).toBe('GOOD SCAN');
    expect(aimVm.secondaryReadout).toBe('ALIGN GOOD TARGET');
    expect(aimVm.showMosaicButton).toBe(false);
    expect(aimVm.mosaicEnabled).toBe(false);

    app.lock(0);
    const onTargetVm = app.computeView(snap({ headingRad: 0 }));
    expect(onTargetVm.phase).toBe('LOCKED');
    expect(onTargetVm.statusText).toBe('GOOD ON TARGET');
    expect(onTargetVm.buttonLabel).toBe('재조준');

    const offTargetVm = app.computeView(snap({ headingRad: Math.PI / 2 }));
    expect(offTargetVm.statusText).toBe('GOOD LOCKED');
  });

  it('supports finger-gun (gun) mode with gun copy and disables mosaic button/effect', () => {
    const app = createAppState();
    app.selectGesture('middle');
    app.toggleMosaic();

    app.selectGesture('gun');
    const aimVm = app.computeView(snap());
    expect(aimVm.phase).toBe('AIMING');
    expect(aimVm.gesture).toBe('gun');
    expect(aimVm.buttonLabel).toBe('빵야 락온');
    expect(aimVm.statusText).toBe('GUN SCAN');
    expect(aimVm.secondaryReadout).toBe('ALIGN GUN TARGET');
    expect(aimVm.showMosaicButton).toBe(false);
    expect(aimVm.mosaicEnabled).toBe(false);

    app.lock(0);
    expect(app.computeView(snap({ headingRad: 0 })).statusText).toBe('GUN ON TARGET');
    expect(app.computeView(snap({ headingRad: Math.PI / 2 })).statusText).toBe('GUN LOCKED');
  });

  it('supports rock, paper, and scissors modes with clean copy and disabled mosaic', () => {
    const app = createAppState();
    app.selectGesture('middle');
    app.toggleMosaic();

    for (const [gesture, btn, scan, onTgt, locked] of [
      ['v', '브이 락온', 'V SCAN', 'V ON TARGET', 'V LOCKED'],
      ['scissors', '가위 락온', 'SCISSORS SCAN', 'SCISSORS ON TARGET', 'SCISSORS LOCKED'],
      ['rock', '바위 락온', 'ROCK SCAN', 'ROCK ON TARGET', 'ROCK LOCKED'],
      ['paper', '보 락온', 'PAPER SCAN', 'PAPER ON TARGET', 'PAPER LOCKED'],
    ]) {
      app.selectGesture(gesture);
      const aimVm = app.computeView(snap());
      expect(aimVm.phase).toBe('AIMING');
      expect(aimVm.gesture).toBe(gesture);
      expect(aimVm.buttonLabel).toBe(btn);
      expect(aimVm.statusText).toBe(scan);
      expect(aimVm.showMosaicButton).toBe(false);
      expect(aimVm.mosaicEnabled).toBe(false);

      app.lock(0);
      expect(app.computeView(snap({ headingRad: 0 })).statusText).toBe(onTgt);
      expect(app.computeView(snap({ headingRad: Math.PI / 2 })).statusText).toBe(locked);
    }
  });

  it('shows iOS sensor activation pill when needs-permission and SIM badge when in sim mode', () => {
    const app = createAppState();
    app.selectGesture('middle');
    const iosVm = app.computeView(snap({ mode: 'needs-permission', hasLiveSample: false }));
    expect(iosVm.showPermissionButton).toBe(true);
    expect(iosVm.sensorBadgeText).toBe('센서 활성화');

    const simVm = app.computeView(snap({ mode: 'sim', hasLiveSample: false }));
    expect(simVm.showPermissionButton).toBe(false);
    expect(simVm.sensorBadgeText).toBe('SIM MODE · DRAG');
  });

  it('ignores non-finite lock headings and invalid gesture names', () => {
    const app = createAppState();
    app.selectGesture('invalid-gesture');
    expect(app.getState().phase).toBe('SELECT');

    app.selectGesture('middle');
    app.lock(Number.NaN);
    expect(app.getState().phase).toBe('AIMING');

    app.lock(Math.PI / 4);
    app.lock(Math.PI / 2);
    expect(app.computeView(snap({ headingRad: Math.PI / 2 })).primaryReadout).toBe('Δ 000°');
  });
});
