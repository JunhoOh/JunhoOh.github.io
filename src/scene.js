import * as THREE from 'three';
import { lerpAngle } from './orientation.js';

const COLOR_LOCKED = new THREE.Color(0xff3b30);
const COLOR_ON_TARGET = new THREE.Color(0x00ff88);
const COLOR_RADAR_BASE = new THREE.Color(0x00cc70);

const CAMERA_LOOK_TARGET = new THREE.Vector3(0, 0.35, 0);
const CAMERA_VIEW_DIR = new THREE.Vector3(0, 1.85, 4.75).normalize();
const RIG_BOUNDING_RADIUS = 2.45;

/**
 * Frames the camera so the full 3D hand + radar ring + directional arrow stay inside
 * viewport bounds across all yaw angles and portrait/landscape aspect ratios.
 */
export function fitCameraToRig(camera, aspect) {
  const safeAspect = Math.max(0.2, aspect || 1);
  const vHalf = THREE.MathUtils.degToRad(camera.fov * 0.5);
  const hHalf = Math.atan(Math.tan(vHalf) * safeAspect);
  const distance = Math.max(
    RIG_BOUNDING_RADIUS / Math.sin(vHalf),
    RIG_BOUNDING_RADIUS / Math.sin(hHalf),
  );

  camera.aspect = safeAspect;
  camera.position.copy(CAMERA_LOOK_TARGET).addScaledVector(CAMERA_VIEW_DIR, distance);
  camera.lookAt(CAMERA_LOOK_TARGET);
  camera.updateProjectionMatrix();
}

function addSegment(parent, radiusTop, radiusBottom, length, material, wireMaterial) {
  const geo = new THREE.CapsuleGeometry((radiusTop + radiusBottom) * 0.5, Math.max(0.01, length), 6, 12);
  const mesh = new THREE.Mesh(geo, material);
  parent.add(mesh);
  if (wireMaterial) {
    const wire = new THREE.Mesh(geo, wireMaterial);
    wire.scale.setScalar(1.015);
    parent.add(wire);
  }
  return mesh;
}

function buildCurledFinger(name, { x, y, scale, bodyMat, wireMat, accentMat }) {
  const group = new THREE.Group();
  group.name = name;
  group.position.set(x, y, -0.02);

  // MCP knuckle
  const knuckle = new THREE.Mesh(new THREE.SphereGeometry(0.115 * scale, 10, 10), bodyMat);
  group.add(knuckle);

  // Proximal phalanx projecting forward (+Z)
  const prox = new THREE.Group();
  prox.rotation.x = 1.42;
  const proxMesh = addSegment(prox, 0.105 * scale, 0.11 * scale, 0.24 * scale, bodyMat, wireMat);
  proxMesh.position.y = 0.15 * scale;
  group.add(prox);

  // Middle + distal curled down into palm (+Z, -Y)
  const curl = new THREE.Group();
  curl.position.set(0, 0.03 * scale, 0.30 * scale);
  curl.rotation.x = 2.85;
  const midMesh = addSegment(curl, 0.095 * scale, 0.10 * scale, 0.24 * scale, bodyMat, wireMat);
  midMesh.position.y = 0.14 * scale;

  // Fingernail accent hint at curled tip
  const tipRing = new THREE.Mesh(new THREE.TorusGeometry(0.088 * scale, 0.012, 6, 14), accentMat);
  tipRing.rotation.x = Math.PI / 2;
  tipRing.position.y = 0.27 * scale;
  curl.add(tipRing);

  group.add(curl);
  return group;
}

/**
 * Builds the procedural 3D middle-finger hologram mounted above a spy radar ring.
 * Default local forward direction is -Z (back of hand & radar arrow point toward -Z; palm faces +Z).
 */
export function buildHandRig() {
  const rig = new THREE.Group();
  rig.name = 'targetRig';

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x1a3f32,
    emissive: 0x072017,
    emissiveIntensity: 0.85,
    metalness: 0.35,
    roughness: 0.32,
  });

  const wireMat = new THREE.MeshBasicMaterial({
    color: 0x00ff88,
    wireframe: true,
    transparent: true,
    opacity: 0.14,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: COLOR_LOCKED.clone(),
    emissive: COLOR_LOCKED.clone(),
    emissiveIntensity: 1.1,
    metalness: 0.2,
    roughness: 0.25,
  });

  const radarRingMat = new THREE.MeshBasicMaterial({
    color: COLOR_RADAR_BASE.clone(),
    transparent: true,
    opacity: 0.72,
  });

  const accentWireMat = new THREE.MeshBasicMaterial({
    color: COLOR_LOCKED.clone(),
    transparent: true,
    opacity: 0.9,
  });

  const handPivot = new THREE.Group();
  handPivot.name = 'handPivot';
  handPivot.position.set(0, 0.15, 0);
  // Lean slightly forward toward -Z so direction reads clearly from overhead/angled views
  handPivot.rotation.x = -0.3;

  // Palm + wrist cuff
  const palm = new THREE.Group();
  palm.name = 'palm';

  const palmCore = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.86, 0.34), bodyMat);
  palmCore.position.set(-0.04, -0.02, 0);
  palm.add(palmCore);
  const palmCoreWire = new THREE.Mesh(palmCore.geometry, wireMat);
  palmCoreWire.position.copy(palmCore.position);
  palmCoreWire.scale.setScalar(1.015);
  palm.add(palmCoreWire);

  // Rounded palm sides & heel so silhouette reads sculpted instead of boxy
  const palmRounded = new THREE.Mesh(new THREE.SphereGeometry(0.52, 16, 14), bodyMat);
  palmRounded.scale.set(1.02, 0.92, 0.44);
  palmRounded.position.set(-0.04, -0.06, 0.01);
  palm.add(palmRounded);

  const thenarPad = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 12), bodyMat);
  thenarPad.scale.set(0.9, 1.15, 0.75);
  thenarPad.position.set(0.32, -0.22, 0.12);
  palm.add(thenarPad);

  const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.31, 0.46, 16), bodyMat);
  wrist.position.set(-0.02, -0.64, -0.01);
  palm.add(wrist);

  const wristBand = new THREE.Mesh(new THREE.TorusGeometry(0.355, 0.022, 8, 24), accentMat);
  wristBand.rotation.x = Math.PI / 2;
  wristBand.position.set(-0.02, -0.49, -0.01);
  palm.add(wristBand);

  handPivot.add(palm);

  // Extended middle finger rising straight along +Y
  const middleFinger = new THREE.Group();
  middleFinger.name = 'middleFinger';
  middleFinger.position.set(0.02, 0.42, -0.02);

  const midKnuckle = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), bodyMat);
  middleFinger.add(midKnuckle);

  const phalanx1 = addSegment(middleFinger, 0.126, 0.132, 0.34, bodyMat, wireMat);
  phalanx1.position.y = 0.24;

  const joint1Ring = new THREE.Mesh(new THREE.TorusGeometry(0.128, 0.014, 8, 18), accentMat);
  joint1Ring.rotation.x = Math.PI / 2;
  joint1Ring.position.y = 0.47;
  middleFinger.add(joint1Ring);

  const phalanx2 = addSegment(middleFinger, 0.115, 0.122, 0.28, bodyMat, wireMat);
  phalanx2.position.y = 0.68;

  const joint2Ring = new THREE.Mesh(new THREE.TorusGeometry(0.116, 0.013, 8, 18), accentMat);
  joint2Ring.rotation.x = Math.PI / 2;
  joint2Ring.position.y = 0.88;
  middleFinger.add(joint2Ring);

  const phalanx3 = addSegment(middleFinger, 0.102, 0.11, 0.20, bodyMat, wireMat);
  phalanx3.position.y = 1.05;

  // Nail highlight on back (-Z) of fingertip
  const nail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 0.025), accentMat);
  nail.position.set(0, 1.13, -0.102);
  middleFinger.add(nail);

  handPivot.add(middleFinger);

  // Curled index, ring, pinky fingers
  handPivot.add(
    buildCurledFinger('indexFinger', { x: 0.29, y: 0.40, scale: 1.0, bodyMat, wireMat, accentMat }),
  );
  handPivot.add(
    buildCurledFinger('ringFinger', { x: -0.24, y: 0.38, scale: 0.96, bodyMat, wireMat, accentMat }),
  );
  handPivot.add(
    buildCurledFinger('pinkyFinger', { x: -0.46, y: 0.32, scale: 0.82, bodyMat, wireMat, accentMat }),
  );

  // Wrapped thumb across front (+Z) of curled index/middle base
  const thumb = new THREE.Group();
  thumb.name = 'thumb';
  thumb.position.set(0.49, -0.06, 0.12);

  const thumbBase = new THREE.Group();
  thumbBase.rotation.set(0.45, -0.25, 0.42);
  const thumbSeg1 = addSegment(thumbBase, 0.125, 0.135, 0.24, bodyMat, wireMat);
  thumbSeg1.position.y = 0.18;
  thumb.add(thumbBase);

  const thumbTip = new THREE.Group();
  thumbTip.position.set(-0.15, 0.30, 0.18);
  thumbTip.rotation.set(0.15, -0.1, 1.25);
  const thumbSeg2 = addSegment(thumbTip, 0.108, 0.116, 0.20, bodyMat, wireMat);
  thumbSeg2.position.y = 0.14;
  thumb.add(thumbTip);

  handPivot.add(thumb);
  rig.add(handPivot);

  // Spy radar compass ring on XZ plane
  const radarRing = new THREE.Group();
  radarRing.name = 'radarRing';
  radarRing.position.set(0, -0.82, 0);

  const outerTorus = new THREE.Mesh(new THREE.TorusGeometry(1.36, 0.022, 10, 64), accentMat);
  outerTorus.rotation.x = Math.PI / 2;
  radarRing.add(outerTorus);

  const innerTorus = new THREE.Mesh(new THREE.TorusGeometry(0.98, 0.012, 8, 48), radarRingMat);
  innerTorus.rotation.x = Math.PI / 2;
  radarRing.add(innerTorus);

  // 12 radial azimuth ticks
  const tickGeo = new THREE.BoxGeometry(0.025, 0.015, 0.14);
  for (let i = 0; i < 12; i += 1) {
    const angle = (i / 12) * Math.PI * 2;
    const tick = new THREE.Mesh(tickGeo, i === 0 ? accentMat : radarRingMat);
    const radius = 1.22;
    tick.position.set(Math.sin(angle) * radius, 0, -Math.cos(angle) * radius);
    tick.rotation.y = -angle;
    radarRing.add(tick);
  }

  // Forward directional pointer arrow along -Z
  const directionArrow = new THREE.Group();
  directionArrow.name = 'directionArrow';
  directionArrow.position.set(0, 0.01, -1.62);

  const arrowCone = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.46, 4), accentMat);
  arrowCone.rotation.x = -Math.PI / 2;
  arrowCone.rotation.y = Math.PI / 4;
  directionArrow.add(arrowCone);

  const beam = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.012, 0.72), accentWireMat);
  beam.position.set(0, 0, 0.56);
  directionArrow.add(beam);

  radarRing.add(directionArrow);
  rig.add(radarRing);

  rig.userData.accentMaterials = [accentMat, accentWireMat];
  rig.userData.handPivot = handPivot;
  return rig;
}

export function createRadarScene(
  canvas,
  {
    renderer: customRenderer = null,
    requestFrame = (cb) => globalThis.requestAnimationFrame(cb),
    cancelFrame = (id) => globalThis.cancelAnimationFrame(id),
  } = {},
) {
  const renderer =
    customRenderer ??
    new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
  renderer.shadowMap.enabled = false;
  renderer.setPixelRatio(Math.min(globalThis.window?.devicePixelRatio || 1, 2));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 40);
  fitCameraToRig(camera, 1);

  // Crisp tactical rim + key lighting
  scene.add(new THREE.AmbientLight(0x3a6b58, 1.35));

  const keyLight = new THREE.DirectionalLight(0xb8ffe2, 1.75);
  keyLight.position.set(2.4, 4.2, 3.5);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xff6b5a, 1.15);
  rimLight.position.set(-2.8, 1.8, -3.2);
  scene.add(rimLight);

  const rig = buildHandRig();
  rig.visible = false;
  scene.add(rig);

  let rafId = null;
  let lastTime = 0;
  let elapsed = 0;
  let currentYaw = 0;
  let desiredYaw = 0;
  let isVisible = false;
  let isOnTarget = false;
  let destroyed = false;

  const setOnTarget = (onTarget) => {
    const next = Boolean(onTarget);
    if (next === isOnTarget) return;
    isOnTarget = next;
    const targetColor = next ? COLOR_ON_TARGET : COLOR_LOCKED;
    for (const mat of rig.userData.accentMaterials) {
      mat.color.copy(targetColor);
      if (mat.emissive) mat.emissive.copy(targetColor);
    }
    rimLight.color.copy(targetColor);
  };

  const setVisible = (visible) => {
    const next = Boolean(visible);
    if (next === isVisible) return;
    isVisible = next;
    rig.visible = isVisible;
    if (isVisible) {
      currentYaw = desiredYaw;
      rig.rotation.y = currentYaw;
    }
  };

  const setTargetDelta = (deltaRad) => {
    if (!Number.isFinite(deltaRad)) return;
    desiredYaw = -deltaRad;
  };

  const resize = (width, height) => {
    if (destroyed || width <= 0 || height <= 0) return;
    renderer.setPixelRatio(Math.min(globalThis.window?.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    fitCameraToRig(camera, width / height);
  };

  const tick = (now) => {
    if (destroyed) return;
    rafId = requestFrame(tick);

    const dt = lastTime ? Math.min(0.1, (now - lastTime) / 1000) : 0.016;
    lastTime = now;
    elapsed += dt;

    if (isVisible) {
      currentYaw = lerpAngle(currentYaw, desiredYaw, Math.min(1, dt * 12));
      rig.rotation.y = currentYaw;
      rig.userData.handPivot.position.y = 0.15 + Math.sin(elapsed * 2.6) * 0.055;
      renderer.render(scene, camera);
    } else {
      renderer.clear();
    }
  };

  const start = () => {
    if (destroyed || rafId !== null) return;
    lastTime = 0;
    rafId = requestFrame(tick);
  };

  const stop = () => {
    if (rafId !== null) {
      cancelFrame(rafId);
      rafId = null;
    }
  };

  const destroy = () => {
    if (destroyed) return;
    destroyed = true;
    stop();
    const disposedGeos = new Set();
    const disposedMats = new Set();
    rig.traverse((obj) => {
      if (obj.geometry && !disposedGeos.has(obj.geometry)) {
        disposedGeos.add(obj.geometry);
        obj.geometry.dispose();
      }
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if (!disposedMats.has(mat)) {
            disposedMats.add(mat);
            mat.dispose();
          }
        }
      }
    });
    renderer.dispose();
  };

  return {
    setVisible,
    setTargetDelta,
    setOnTarget,
    resize,
    start,
    stop,
    destroy,
  };
}
