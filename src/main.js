import './style.css';
import { createAppState } from './app-state.js';
import { createCameraController } from './camera.js';
import { computeTargetRelativeQuaternion } from './orientation.js';
import {
  CHAMBER_GESTURES,
  CHAMBER_STEP_RAD,
  getChamberIndexForAngle,
  getGestureForAngle,
  getNearestSnapAngle,
  getTargetAngleForChamber,
  projectFlickSnapAngle,
  wrapAngleDelta,
} from './revolver.js';
import { createOrientationController } from './sensor.js';
import { createRadarScene } from './scene.js';

const appEl = document.getElementById('app');
const selectScreenEl = document.getElementById('select-screen');
const previewIconEl = document.getElementById('preview-icon');
const previewNameEl = document.getElementById('preview-name');
const previewDescEl = document.getElementById('preview-desc');
const revolverStageEl = document.getElementById('revolver-stage');
const revolverWheelEl = document.getElementById('revolver-wheel');
const revolverDiscEl = document.getElementById('revolver-disc');
const revolverChamberEls = Array.from(document.querySelectorAll('.revolver-chamber'));
const selectConfirmBtnEl = document.getElementById('select-confirm-btn');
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

const GESTURE_PREVIEW_META = {
  heart: {
    icon: '🫰',
    name: '손가락 하트',
    desc: '좋아하는 대상 방향으로 하트 고정',
    confirmLabel: '하트 조준 시작',
  },
  good: {
    icon: '👍',
    name: '굿 손가락',
    desc: '최고인 대상 방향으로 엄지 고정',
    confirmLabel: '굿 조준 시작',
  },
  gun: {
    icon: '👉',
    name: '빵야 손가락',
    desc: '타깃 정면으로 검지 총 조준',
    confirmLabel: '빵야 조준 시작',
  },
  v: {
    icon: '✌️',
    name: '브이',
    desc: '타깃 향해 손바닥 브이 고정',
    confirmLabel: '브이 조준 시작',
  },
  scissors: {
    icon: '✌️',
    name: '가위',
    desc: '타깃 향해 정면 가위 고정',
    confirmLabel: '가위 조준 시작',
  },
  rock: {
    icon: '✊',
    name: '바위',
    desc: '타깃 향해 묵직한 주먹 고정',
    confirmLabel: '바위 조준 시작',
  },
  paper: {
    icon: '🖐️',
    name: '보',
    desc: '타깃 향해 다섯 손가락 보 고정',
    confirmLabel: '보 조준 시작',
  },
  middle: {
    icon: '🖕',
    name: '가운데 손가락',
    desc: '타깃 방향으로 끝까지 고정',
    confirmLabel: '타깃 조준 시작',
  },
};

let wheelAngleRad = 0;
let wheelTargetRad = 0;
let wheelActiveIdx = 0;
let wheelSnapRaf = null;
let wheelPointerId = null;
let wheelLastPointerAngle = 0;
let wheelLastPointerTime = 0;
let wheelVelocityRad = 0;
let wheelDragStartX = 0;
let wheelDragStartY = 0;
let wheelDragDistance = 0;
let wheelTappedChamberIdx = null;

function stopWheelSnap() {
  if (wheelSnapRaf !== null) {
    cancelAnimationFrame(wheelSnapRaf);
    wheelSnapRaf = null;
  }
}

function renderRevolver(triggerHaptic = false) {
  const deg = (wheelAngleRad * 180) / Math.PI;
  revolverDiscEl.style.setProperty('--wheel-rot', `${deg.toFixed(2)}deg`);

  const nextIdx = getChamberIndexForAngle(wheelAngleRad);
  if (nextIdx !== wheelActiveIdx) {
    wheelActiveIdx = nextIdx;
    if (triggerHaptic) {
      navigator.vibrate?.(8);
    }
  }

  const activeGesture = getGestureForAngle(wheelAngleRad);
  const meta = GESTURE_PREVIEW_META[activeGesture] ?? GESTURE_PREVIEW_META.heart;
  selectScreenEl.dataset.previewGesture = activeGesture;
  previewIconEl.textContent = meta.icon;
  previewNameEl.textContent = meta.name;
  previewDescEl.textContent = meta.desc;
  selectConfirmBtnEl.textContent = meta.confirmLabel;

  for (const el of revolverChamberEls) {
    el.dataset.active = String(Number(el.dataset.chamber) === wheelActiveIdx);
  }
}

function animateWheelTo(targetRad) {
  stopWheelSnap();
  wheelTargetRad = targetRad;
  const step = () => {
    const diff = wheelTargetRad - wheelAngleRad;
    if (Math.abs(diff) < 0.004) {
      wheelAngleRad = wheelTargetRad;
      wheelSnapRaf = null;
      renderRevolver(true);
      return;
    }
    wheelAngleRad += diff * 0.24;
    renderRevolver(true);
    wheelSnapRaf = requestAnimationFrame(step);
  };
  wheelSnapRaf = requestAnimationFrame(step);
}

function syncWheelToGesture(gesture) {
  stopWheelSnap();
  if (getGestureForAngle(wheelAngleRad) === gesture) {
    wheelAngleRad = getNearestSnapAngle(wheelAngleRad);
  } else {
    const idx = CHAMBER_GESTURES.indexOf(gesture);
    if (idx >= 0) {
      wheelAngleRad = getTargetAngleForChamber(wheelAngleRad, idx);
    }
  }
  wheelTargetRad = wheelAngleRad;
  renderRevolver(false);
}

function confirmSelectedGesture() {
  stopWheelSnap();
  const chosen = getGestureForAngle(wheelAngleRad);
  appState.selectGesture(chosen);
  renderHud(sensor.getSnapshot());
  syncCanvasSize();
}

function getPointerWheelAngle(clientX, clientY) {
  const rect = revolverWheelEl.getBoundingClientRect();
  const cx = rect.left + rect.width * 0.5;
  const cy = rect.top + rect.height * 0.5;
  const dx = clientX - cx;
  const dy = clientY - cy;
  if (Math.hypot(dx, dy) < 14) return null;
  return Math.atan2(dy, dx);
}

revolverStageEl.addEventListener('pointerdown', (e) => {
  if (wheelPointerId !== null) return;
  const startAngle = getPointerWheelAngle(e.clientX, e.clientY);
  if (startAngle === null) return;

  stopWheelSnap();
  wheelPointerId = e.pointerId;
  wheelLastPointerAngle = startAngle;
  wheelLastPointerTime = performance.now();
  wheelVelocityRad = 0;
  wheelDragStartX = e.clientX;
  wheelDragStartY = e.clientY;
  wheelDragDistance = 0;
  const chamberBtn = e.target.closest?.('.revolver-chamber');
  wheelTappedChamberIdx = chamberBtn ? Number(chamberBtn.dataset.chamber) : null;
  revolverStageEl.setPointerCapture?.(e.pointerId);
});

revolverStageEl.addEventListener('pointermove', (e) => {
  if (e.pointerId !== wheelPointerId) return;
  wheelDragDistance = Math.max(
    wheelDragDistance,
    Math.hypot(e.clientX - wheelDragStartX, e.clientY - wheelDragStartY),
  );
  const nextAngle = getPointerWheelAngle(e.clientX, e.clientY);
  if (nextAngle === null) return;

  const delta = wrapAngleDelta(wheelLastPointerAngle, nextAngle);
  const now = performance.now();
  const dt = Math.max(0.008, (now - wheelLastPointerTime) / 1000);
  wheelVelocityRad = wheelVelocityRad * 0.65 + (delta / dt) * 0.35;
  wheelLastPointerAngle = nextAngle;
  wheelLastPointerTime = now;
  wheelAngleRad += delta;
  renderRevolver(true);
});

function releaseWheelPointer(e) {
  if (e.pointerId !== wheelPointerId) return;
  wheelPointerId = null;

  if (wheelDragDistance < 10 && wheelTappedChamberIdx !== null) {
    if (wheelTappedChamberIdx === wheelActiveIdx) {
      confirmSelectedGesture();
    } else {
      animateWheelTo(getTargetAngleForChamber(wheelAngleRad, wheelTappedChamberIdx));
    }
    return;
  }

  animateWheelTo(projectFlickSnapAngle(wheelAngleRad, wheelVelocityRad));
}

revolverStageEl.addEventListener('pointerup', releaseWheelPointer);
revolverStageEl.addEventListener('pointercancel', releaseWheelPointer);

revolverStageEl.addEventListener(
  'wheel',
  (e) => {
    if (appState.getState().phase !== 'SELECT') return;
    e.preventDefault();
    const base = wheelSnapRaf !== null ? wheelTargetRad : getNearestSnapAngle(wheelAngleRad);
    const dir = e.deltaY >= 0 ? -1 : 1;
    animateWheelTo(base + dir * CHAMBER_STEP_RAD);
  },
  { passive: false },
);

selectConfirmBtnEl.addEventListener('click', confirmSelectedGesture);

// Keyboard activation on a focused chamber button (detail === 0 skips pointer-handled clicks)
revolverDiscEl.addEventListener('click', (e) => {
  if (e.detail !== 0) return;
  const btn = e.target.closest?.('.revolver-chamber');
  if (!btn) return;
  const idx = Number(btn.dataset.chamber);
  if (idx === wheelActiveIdx) {
    confirmSelectedGesture();
  } else {
    animateWheelTo(getTargetAngleForChamber(wheelAngleRad, idx));
  }
});

window.addEventListener('keydown', (e) => {
  if (appState.getState().phase !== 'SELECT') return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
    e.preventDefault();
    const base = wheelSnapRaf !== null ? wheelTargetRad : getNearestSnapAngle(wheelAngleRad);
    animateWheelTo(base - CHAMBER_STEP_RAD);
  } else if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
    e.preventDefault();
    const base = wheelSnapRaf !== null ? wheelTargetRad : getNearestSnapAngle(wheelAngleRad);
    animateWheelTo(base + CHAMBER_STEP_RAD);
  } else if (e.key === 'Enter' && !e.target?.closest?.('button')) {
    e.preventDefault();
    confirmSelectedGesture();
  }
});

backBtnEl.addEventListener('click', () => {
  const prevGesture = appState.getState().gesture;
  appState.backToSelect();
  syncWheelToGesture(prevGesture);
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
  stopWheelSnap();
  camera.destroy();
  sensor.destroy();
  radarScene.destroy();
});

renderRevolver(false);
syncCanvasSize();
radarScene.start();
sensor.start();
renderHud(sensor.getSnapshot());
