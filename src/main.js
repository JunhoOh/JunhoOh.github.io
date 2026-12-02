import './style.css';
import { createAppState } from './app-state.js';
import { createCameraController } from './camera.js';
import { computeTargetRelativeQuaternion } from './orientation.js';
import { createOrientationController } from './sensor.js';
import { createRadarScene } from './scene.js';

const appEl = document.getElementById('app');
const selectScreenEl = document.getElementById('select-screen');
const backBtnEl = document.getElementById('back-btn');
const cameraBgEl = document.getElementById('camera-bg');
const statusTextEl = document.getElementById('status-text');
const primaryReadoutEl = document.getElementById('primary-readout');
const secondaryReadoutEl = document.getElementById('secondary-readout');
const sensorPillEl = document.getElementById('sensor-pill');
const mosaicBtnEl = document.getElementById('mosaic-btn');
const compassTapeEl = document.getElementById('compass-tape');
const stageEl = document.getElementById('stage');
const canvasEl = document.getElementById('radar-canvas');
const mosaicCanvasEl = document.getElementById('mosaic-canvas');
const cameraBtnEl = document.getElementById('camera-btn');
const actionBtnEl = document.getElementById('action-btn');

// Build a seamless 3-cycle compass tape (every 15 deg = 32px, 24 ticks per 360 deg = 768px per cycle)
const TICK_STEP_DEG = 15;
const TICK_WIDTH_PX = 32;
const PX_PER_DEG = TICK_WIDTH_PX / TICK_STEP_DEG;
const CARDINALS = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };

function buildCompassTape() {
  const frag = document.createDocumentFragment();
  for (let cycle = -1; cycle <= 1; cycle += 1) {
    for (let deg = 0; deg < 360; deg += TICK_STEP_DEG) {
      const span = document.createElement('span');
      const cardinal = CARDINALS[deg];
      span.className = cardinal ? 'compass-tick cardinal' : 'compass-tick';
      span.textContent = cardinal ?? String(deg).padStart(3, '0');
      frag.appendChild(span);
    }
  }
  compassTapeEl.appendChild(frag);
}

buildCompassTape();

const appState = createAppState();
const radarScene = createRadarScene(canvasEl, { mosaicCanvas: mosaicCanvasEl });

let isLocking = false;
let activePointerId = null;
let lastPointerX = 0;
let lastPointerY = 0;

function updateCompassTape(headingRad) {
  const deg = (((headingRad * 180) / Math.PI) % 360 + 360) % 360;
  // Center of the middle cycle (360 deg offset + half tick width so 000 aligns under center mark)
  const offsetPx = (360 + deg) * PX_PER_DEG + TICK_WIDTH_PX * 0.5;
  compassTapeEl.style.transform = `translate3d(${-offsetPx.toFixed(1)}px, 0, 0)`;
}

function renderHud(sensorSnap) {
  const vm = appState.computeView(sensorSnap);

  appEl.dataset.phase = vm.phase;
  appEl.dataset.gesture = vm.gesture;
  appEl.dataset.onTarget = String(vm.onTarget);
  appEl.dataset.mosaic = vm.mosaicEnabled ? 'on' : 'off';

  statusTextEl.textContent = vm.statusText;
  primaryReadoutEl.textContent = vm.primaryReadout;
  secondaryReadoutEl.textContent = vm.secondaryReadout;
  actionBtnEl.textContent = vm.buttonLabel;

  mosaicBtnEl.hidden = !vm.showMosaicButton;
  mosaicBtnEl.textContent = vm.mosaicButtonLabel;
  mosaicBtnEl.setAttribute('aria-pressed', String(vm.mosaicEnabled));

  sensorPillEl.textContent = vm.sensorBadgeText;
  sensorPillEl.disabled = !vm.showPermissionButton;

  updateCompassTape(sensorSnap.headingRad);

  const isLocked = vm.phase === 'LOCKED';
  canvasEl.style.visibility = isLocked ? 'visible' : 'hidden';
  radarScene.setGesture(vm.gesture);
  if (isLocked && sensorSnap.deviceQuaternion) {
    const lockedHeading = appState.getState().lockedHeadingRad ?? 0;
    const relQuat = computeTargetRelativeQuaternion(sensorSnap.deviceQuaternion, lockedHeading);
    radarScene.setTargetQuaternion(relQuat);
  }
  radarScene.setMosaicEnabled(vm.mosaicEnabled);
  radarScene.setOnTarget(vm.onTarget);
  radarScene.setVisible(isLocked);
}

function renderCameraState(camSnap) {
  appEl.dataset.camera = camSnap.active ? 'on' : 'off';
  cameraBtnEl.setAttribute('aria-pressed', String(camSnap.active));
  if (camSnap.status === 'on') {
    cameraBtnEl.textContent = '카메라 OFF';
  } else if (camSnap.status === 'starting') {
    cameraBtnEl.textContent = '연결 중...';
  } else if (camSnap.status === 'denied') {
    cameraBtnEl.textContent = '권한 거부';
  } else if (camSnap.status === 'unsupported') {
    cameraBtnEl.textContent = '카메라 불가';
  } else {
    cameraBtnEl.textContent = '카메라 ON';
  }
}

const camera = createCameraController({
  mediaDevices: navigator.mediaDevices,
  videoEl: cameraBgEl,
  onChange: renderCameraState,
});

const sensor = createOrientationController({
  onChange: renderHud,
});

function syncCanvasSize() {
  const rect = stageEl.getBoundingClientRect();
  radarScene.resize(rect.width, rect.height);
}

selectScreenEl.addEventListener('click', (e) => {
  const card = e.target.closest?.('[data-gesture]');
  if (!card) return;
  appState.selectGesture(card.dataset.gesture);
  renderHud(sensor.getSnapshot());
  syncCanvasSize();
});

backBtnEl.addEventListener('click', () => {
  appState.backToSelect();
  renderHud(sensor.getSnapshot());
});

cameraBtnEl.addEventListener('click', () => {
  camera.toggle();
});

mosaicBtnEl.addEventListener('click', () => {
  appState.toggleMosaic();
  renderHud(sensor.getSnapshot());
});

sensorPillEl.addEventListener('click', async () => {
  if (sensor.getSnapshot().mode !== 'needs-permission') return;
  const snap = await sensor.requestPermissionAndStart();
  renderHud(snap);
});

actionBtnEl.addEventListener('click', async () => {
  if (isLocking) return;

  if (appState.getState().phase === 'LOCKED') {
    appState.reset();
    renderHud(sensor.getSnapshot());
    return;
  }

  isLocking = true;
  try {
    let snap = sensor.getSnapshot();
    if (snap.mode === 'needs-permission') {
      snap = await sensor.requestPermissionAndStart();
    }
    appState.lock(snap.headingRad);
    renderHud(sensor.getSnapshot());
  } finally {
    isLocking = false;
  }
});

// Desktop / non-sensor drag-to-rotate fallback (horizontal yaw + vertical pitch)
stageEl.addEventListener('pointerdown', (e) => {
  if (activePointerId !== null) return;
  activePointerId = e.pointerId;
  lastPointerX = e.clientX;
  lastPointerY = e.clientY;
  stageEl.setPointerCapture?.(e.pointerId);
});

stageEl.addEventListener('pointermove', (e) => {
  if (e.pointerId !== activePointerId) return;
  const dx = e.clientX - lastPointerX;
  const dy = e.clientY - lastPointerY;
  lastPointerX = e.clientX;
  lastPointerY = e.clientY;
  sensor.applyDragDeltaPx(dx, dy);
});

function releasePointer(e) {
  if (e.pointerId !== activePointerId) return;
  activePointerId = null;
}

stageEl.addEventListener('pointerup', releasePointer);
stageEl.addEventListener('pointercancel', releasePointer);

window.addEventListener('resize', syncCanvasSize);
window.addEventListener('orientationchange', syncCanvasSize);
window.screen?.orientation?.addEventListener?.('change', syncCanvasSize);
window.addEventListener('beforeunload', () => {
  camera.destroy();
  sensor.destroy();
  radarScene.destroy();
});

syncCanvasSize();
radarScene.start();
sensor.start();
renderHud(sensor.getSnapshot());
