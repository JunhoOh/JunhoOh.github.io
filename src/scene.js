import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import handGlbUrl from './assets/hand-right.glb?url';

const COLOR_LOCKED = new THREE.Color(0xff3b30);
const COLOR_ON_TARGET = new THREE.Color(0x00ff88);
const GESTURE_ACCENT_COLORS = {
  middle: { locked: COLOR_LOCKED, onTarget: COLOR_ON_TARGET },
  heart: { locked: new THREE.Color(0xff4d8d), onTarget: new THREE.Color(0xff94be) },
  good: { locked: new THREE.Color(0xffb800), onTarget: new THREE.Color(0xffe066) },
  gun: { locked: new THREE.Color(0x00d4ff), onTarget: new THREE.Color(0x7cebff) },
  v: { locked: new THREE.Color(0x84ff4d), onTarget: new THREE.Color(0xc3ff9e) },
  scissors: { locked: new THREE.Color(0xa855f7), onTarget: new THREE.Color(0xd8b4fe) },
  rock: { locked: new THREE.Color(0xff7a29), onTarget: new THREE.Color(0xffb380) },
  paper: { locked: new THREE.Color(0x4f9eff), onTarget: new THREE.Color(0xa3ccff) },
};
const COLOR_RADAR_BASE = new THREE.Color(0x00cc70);

const CAMERA_LOOK_TARGET = new THREE.Vector3(0, 0.25, 0);
const CAMERA_VIEW_DIR = new THREE.Vector3(0, 0.45, 5.0).normalize();
const RIG_BOUNDING_RADIUS = 2.45;

const LOCAL_X = new THREE.Vector3(1, 0, 0);
const LOCAL_Y = new THREE.Vector3(0, 1, 0);
const LOCAL_Z = new THREE.Vector3(0, 0, 1);

// Maps WebXR right-hand rest axes (back +X, wrist +Y, pinky +Z) to upright scene space:
// middle finger straight UP (+Y), back of hand facing target/camera direction (-Z), palm facing viewer (+Z).
const HAND_ORIENT_BASIS = new THREE.Matrix4().makeBasis(
  new THREE.Vector3(0, 0, -1),
  new THREE.Vector3(0, -1, 0),
  new THREE.Vector3(-1, 0, 0),
);
const HAND_ORIENT_QUAT_INV = new THREE.Quaternion()
  .setFromRotationMatrix(HAND_ORIENT_BASIS)
  .invert();

function aimBoneChainWorld(bones, startIndex, desiredWorldDir) {
  const pivot = bones[startIndex];
  const end = bones[bones.length - 1];
  if (!pivot || !end) return;
  const currentDir = end.position.clone().sub(pivot.position).normalize();
  const targetArmatureDir = desiredWorldDir.clone().normalize().applyQuaternion(HAND_ORIENT_QUAT_INV);
  const deltaQ = new THREE.Quaternion().setFromUnitVectors(currentDir, targetArmatureDir);
  const origin = pivot.position.clone();
  for (let i = startIndex; i < bones.length; i += 1) {
    const bone = bones[i];
    if (!bone) continue;
    bone.position.sub(origin).applyQuaternion(deltaQ).add(origin);
    bone.quaternion.premultiply(deltaQ);
  }
}

function rotateBoneChain(bones, jointIndex, localAxis, angleRad) {
  const pivot = bones[jointIndex];
  if (!pivot) return;
  const worldAxis = localAxis.clone().applyQuaternion(pivot.quaternion).normalize();
  const deltaQ = new THREE.Quaternion().setFromAxisAngle(worldAxis, angleRad);
  const origin = pivot.position.clone();

  for (let i = jointIndex; i < bones.length; i += 1) {
    const bone = bones[i];
    if (!bone) continue;
    bone.position.sub(origin).applyQuaternion(deltaQ).add(origin);
    bone.quaternion.premultiply(deltaQ);
  }
}

function scaleFingerLength(bones, startIndex, lengthScale) {
  const anchor = bones[startIndex]?.position.clone();
  if (!anchor) return;
  for (let i = startIndex; i < bones.length; i += 1) {
    const bone = bones[i];
    if (!bone) continue;
    bone.position.sub(anchor).multiplyScalar(lengthScale).add(anchor);
    // Scale only along distal bone axis (local Z) so finger thickness stays natural.
    bone.scale.z *= lengthScale;
  }
}

function disposeSubtree(root) {
  const disposedGeos = new Set();
  const disposedMats = new Set();
  root.traverse((obj) => {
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
}

function captureBoneRestState(handScene) {
  const rest = new Map();
  handScene.traverse((obj) => {
    if (obj.isBone) {
      rest.set(obj.name, {
        position: obj.position.clone(),
        quaternion: obj.quaternion.clone(),
        scale: obj.scale.clone(),
      });
    }
  });
  return rest;
}

function restoreBoneRestState(handScene, rest) {
  handScene.traverse((obj) => {
    if (!obj.isBone) return;
    const saved = rest.get(obj.name);
    if (!saved) return;
    obj.position.copy(saved.position);
    obj.quaternion.copy(saved.quaternion);
    obj.scale.copy(saved.scale);
  });
}

function getHandChains(handScene) {
  const get = (name) => handScene.getObjectByName(name);
  const fJoints = [
    'metacarpal',
    'phalanx-proximal',
    'phalanx-intermediate',
    'phalanx-distal',
    'tip',
  ];
  return {
    indexChain: fJoints.map((j) => get(`index-finger-${j}`)),
    middleChain: fJoints.map((j) => get(`middle-finger-${j}`)),
    ringChain: fJoints.map((j) => get(`ring-finger-${j}`)),
    pinkyChain: fJoints.map((j) => get(`pinky-finger-${j}`)),
    thumbChain: [
      'thumb-metacarpal',
      'thumb-phalanx-proximal',
      'thumb-phalanx-distal',
      'thumb-tip',
    ].map(get),
  };
}

function applyMiddleFingerPose(handScene) {
  const { indexChain, middleChain, ringChain, pinkyChain, thumbChain } = getHandChains(handScene);

  // Curl index finger tightly and deeply into the palm (underneath the thumb)
  rotateBoneChain(indexChain, 1, LOCAL_X, -1.72);
  rotateBoneChain(indexChain, 2, LOCAL_X, -1.75);
  rotateBoneChain(indexChain, 3, LOCAL_X, -1.05);

  // Curl ring and pinky tightly into the palm
  rotateBoneChain(ringChain, 1, LOCAL_X, -1.68);
  rotateBoneChain(ringChain, 2, LOCAL_X, -1.70);
  rotateBoneChain(ringChain, 3, LOCAL_X, -1.00);

  rotateBoneChain(pinkyChain, 1, LOCAL_X, -1.70);
  rotateBoneChain(pinkyChain, 2, LOCAL_X, -1.65);
  rotateBoneChain(pinkyChain, 3, LOCAL_X, -0.95);

  // Wrap thumb over the front/top (+Z, +Y) of the tucked index finger
  rotateBoneChain(thumbChain, 0, LOCAL_Z, 0.32);
  rotateBoneChain(thumbChain, 0, LOCAL_Y, 0.51);
  rotateBoneChain(thumbChain, 0, LOCAL_X, -0.38);
  rotateBoneChain(thumbChain, 1, LOCAL_X, -0.70);
  rotateBoneChain(thumbChain, 2, LOCAL_X, -0.75);

  // Keep middle finger straight up along +Y and trim VR rig length to natural human proportion
  rotateBoneChain(middleChain, 1, LOCAL_X, 0.08);
  scaleFingerLength(middleChain, 1, 0.76);
}

function applyFingerHeartPose(handScene) {
  const { indexChain, middleChain, ringChain, pinkyChain, thumbChain } = getHandChains(handScene);

  // Curl middle, ring, and pinky tightly into the palm (visible tucked on the left side in first-person view)
  rotateBoneChain(middleChain, 1, LOCAL_X, -1.72);
  rotateBoneChain(middleChain, 2, LOCAL_X, -1.75);
  rotateBoneChain(middleChain, 3, LOCAL_X, -1.05);

  rotateBoneChain(ringChain, 1, LOCAL_X, -1.72);
  rotateBoneChain(ringChain, 2, LOCAL_X, -1.72);
  rotateBoneChain(ringChain, 3, LOCAL_X, -1.02);

  rotateBoneChain(pinkyChain, 1, LOCAL_X, -1.74);
  rotateBoneChain(pinkyChain, 2, LOCAL_X, -1.68);
  rotateBoneChain(pinkyChain, 3, LOCAL_X, -0.98);

  // Index curves roundly behind the thumb distal joint so exposed thumb and index tips form a 1:1 V
  rotateBoneChain(indexChain, 1, LOCAL_Y, 0.28);
  rotateBoneChain(indexChain, 1, LOCAL_X, -0.86);
  rotateBoneChain(indexChain, 2, LOCAL_X, -0.64);
  rotateBoneChain(indexChain, 3, LOCAL_X, -0.18);
  scaleFingerLength(indexChain, 1, 0.64);

  // Thumb stands upright in the foreground (+Z in first-person view), forming the right arm of the V
  aimBoneChainWorld(thumbChain, 0, new THREE.Vector3(0.28, 0.93, 0.22));
  rotateBoneChain(thumbChain, 1, LOCAL_X, -0.02);
}

function applyThumbsUpPose(handScene, { extendIndex = false } = {}) {
  const { indexChain, middleChain, ringChain, pinkyChain, thumbChain } = getHandChains(handScene);

  // Curl fingers into a closed grip (leaving index straight forward when in finger-gun mode)
  const curledChains = extendIndex
    ? [middleChain, ringChain, pinkyChain]
    : [indexChain, middleChain, ringChain, pinkyChain];
  for (const chain of curledChains) {
    rotateBoneChain(chain, 1, LOCAL_X, -1.78);
    rotateBoneChain(chain, 2, LOCAL_X, -1.78);
    rotateBoneChain(chain, 3, LOCAL_X, -1.10);
  }

  if (extendIndex) {
    rotateBoneChain(indexChain, 1, LOCAL_X, 0.08);
    scaleFingerLength(indexChain, 1, 0.94);
  }

  // Extend thumb straight outward along +X so holder Z-rotation stands it straight up (+Y)
  aimBoneChainWorld(thumbChain, 0, new THREE.Vector3(0.95, 0.26, 0.10));
  rotateBoneChain(thumbChain, 1, LOCAL_X, 0.04);
  rotateBoneChain(thumbChain, 2, LOCAL_X, 0.04);
  scaleFingerLength(thumbChain, 1, 0.88);
}

function curlFistFinger(chain) {
  rotateBoneChain(chain, 1, LOCAL_X, -1.72);
  rotateBoneChain(chain, 2, LOCAL_X, -1.74);
  rotateBoneChain(chain, 3, LOCAL_X, -1.04);
}

function tuckThumbAcrossFist(thumbChain) {
  rotateBoneChain(thumbChain, 0, LOCAL_Z, 0.34);
  rotateBoneChain(thumbChain, 0, LOCAL_Y, 0.56);
  rotateBoneChain(thumbChain, 0, LOCAL_X, -0.32);
  rotateBoneChain(thumbChain, 1, LOCAL_X, -0.78);
  rotateBoneChain(thumbChain, 2, LOCAL_X, -0.85);
  scaleFingerLength(thumbChain, 1, 0.86);
}

function applyScissorsPose(handScene) {
  const { indexChain, middleChain, ringChain, pinkyChain, thumbChain } = getHandChains(handScene);
  curlFistFinger(ringChain);
  curlFistFinger(pinkyChain);

  // Spread upright index & middle fingers into a crisp V
  rotateBoneChain(indexChain, 1, LOCAL_Y, 0.22);
  rotateBoneChain(indexChain, 1, LOCAL_X, 0.06);
  scaleFingerLength(indexChain, 1, 0.80);

  rotateBoneChain(middleChain, 1, LOCAL_Y, -0.18);
  rotateBoneChain(middleChain, 1, LOCAL_X, 0.06);
  scaleFingerLength(middleChain, 1, 0.80);

  tuckThumbAcrossFist(thumbChain);
}

function applyRockPose(handScene) {
  const { indexChain, middleChain, ringChain, pinkyChain, thumbChain } = getHandChains(handScene);
  curlFistFinger(indexChain);
  curlFistFinger(middleChain);
  curlFistFinger(ringChain);
  curlFistFinger(pinkyChain);
  tuckThumbAcrossFist(thumbChain);
}

function applyPaperPose(handScene) {
  const { indexChain, middleChain, ringChain, pinkyChain, thumbChain } = getHandChains(handScene);

  // Fan all four fingers upright and gently spread apart
  rotateBoneChain(indexChain, 1, LOCAL_Y, 0.22);
  rotateBoneChain(indexChain, 1, LOCAL_X, 0.05);
  scaleFingerLength(indexChain, 1, 0.84);

  rotateBoneChain(middleChain, 1, LOCAL_Y, 0.04);
  rotateBoneChain(middleChain, 1, LOCAL_X, 0.05);
  scaleFingerLength(middleChain, 1, 0.84);

  rotateBoneChain(ringChain, 1, LOCAL_Y, -0.14);
  rotateBoneChain(ringChain, 1, LOCAL_X, 0.05);
  scaleFingerLength(ringChain, 1, 0.84);

  rotateBoneChain(pinkyChain, 1, LOCAL_Y, -0.32);
  rotateBoneChain(pinkyChain, 1, LOCAL_X, 0.05);
  scaleFingerLength(pinkyChain, 1, 0.84);

  aimBoneChainWorld(thumbChain, 0, new THREE.Vector3(0.68, 0.72, 0.14));
  rotateBoneChain(thumbChain, 1, LOCAL_X, 0.04);
  scaleFingerLength(thumbChain, 1, 0.86);
}

const GESTURE_POSE_APPLIERS = {
  middle: (handScene) => applyMiddleFingerPose(handScene),
  heart: (handScene) => applyFingerHeartPose(handScene),
  good: (handScene) => applyThumbsUpPose(handScene),
  gun: (handScene) => applyThumbsUpPose(handScene, { extendIndex: true }),
  v: (handScene) => applyScissorsPose(handScene),
  scissors: (handScene) => applyScissorsPose(handScene),
  rock: (handScene) => applyRockPose(handScene),
  paper: (handScene) => applyPaperPose(handScene),
};

function configureHolderForGesture(holder, gesture) {
  holder.scale.set(1, 1, 1);
  if (gesture === 'heart') {
    // First-person right-hand radial view: thumb edge faces viewer (+Z), curled palm on left (-X), back on right (+X)
    holder.rotation.set(0, -1.18, 0);
    holder.position.set(0.14, 0, 0);
  } else if (gesture === 'good' || gesture === 'rock') {
    // Forward-facing first-person fist: knuckles aim straight toward target (-Z) ahead of wrist (+Z)
    holder.rotation.set(0, -1.68, 1.48);
    holder.position.set(0.08, gesture === 'rock' ? 0.16 : 0.06, 0.24);
  } else if (gesture === 'gun') {
    // Forward-facing finger-gun: extended index barrel aims laser-straight along -Z with thumb cocked up (+Y)
    holder.rotation.set(0, -1.57, 1.54);
    holder.position.set(0.04, 0.02, 0.32);
  } else if (gesture === 'v') {
    // Upright peace V flipped 180 deg so palm faces forward toward the target (-Z)
    holder.rotation.set(0, Math.PI, 0);
    holder.position.set(0.12, 0, 0.25);
  } else if (gesture === 'scissors') {
    // Forward-thrust RPS scissors (rotated 90 deg right + 90 deg down like good/gun): blades point straight along -Z
    holder.rotation.set(0, -1.57, 1.54);
    holder.position.set(0.04, 0.16, 0.34);
  } else if (gesture === 'paper') {
    // Forward-thrust RPS paper (same right 90 + down 90 orientation as scissors/good): 5-finger fan extends along -Z
    holder.rotation.set(0, -1.57, 1.54);
    holder.position.set(0.04, 0.28, 0.34);
  } else {
    holder.rotation.set(0, 0, 0);
    holder.position.set(0, 0, 0);
  }
}

function prepareHandHolder(handScene, gesture = 'middle') {
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xe6ad8a,
    roughness: 0.56,
    metalness: 0.02,
  });

  handScene.traverse((obj) => {
    if (obj.isMesh) {
      if (obj.material) {
        const oldMats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of oldMats) m.dispose?.();
      }
      obj.material = skinMat;
      // Skinned bones moved away from rest pose; prevent stale rest-pose bounding frustum culling.
      obj.frustumCulled = false;
    }
  });

  handScene.quaternion.setFromRotationMatrix(HAND_ORIENT_BASIS);
  handScene.scale.setScalar(11.5);
  handScene.position.set(0.11, 0.22, 0.40);

  const holder = new THREE.Group();
  holder.name = 'posedHandModel';
  configureHolderForGesture(holder, gesture);
  holder.add(handScene);
  return holder;
}

/**
 * Poses the flat WebXR 25-bone right-hand GLB skeleton upright (+Y):
 * middle finger points straight up (+Y), back of hand faces target (-Z), palm faces viewer (+Z),
 * index finger curls tightly underneath while the thumb presses over the front/top of it.
 */
export function poseMiddleFingerHand(handScene) {
  applyMiddleFingerPose(handScene);
  return prepareHandHolder(handScene, 'middle');
}

/**
 * Poses the flat WebXR 25-bone GLB skeleton into a palm-forward Korean finger heart:
 * mirrored to left-hand orientation so thumb points RIGHT (+X) in front while index crosses LEFT (-X) underneath.
 */
export function poseFingerHeartHand(handScene) {
  applyFingerHeartPose(handScene);
  return prepareHandHolder(handScene, 'heart');
}

/**
 * Poses the flat WebXR 25-bone right-hand GLB skeleton into an upright thumbs-up (good) fist:
 * thumb points straight up (+Y) while all four fingers curl into a vertically stacked fist.
 */
export function poseThumbsUpHand(handScene) {
  applyThumbsUpPose(handScene);
  return prepareHandHolder(handScene, 'good');
}

/**
 * Poses the flat WebXR 25-bone right-hand GLB skeleton into a forward-aiming finger gun:
 * same fist & upright thumb as thumbs-up, with the index finger extended straight toward the target (-Z).
 */
export function poseFingerGunHand(handScene) {
  applyThumbsUpPose(handScene, { extendIndex: true });
  return prepareHandHolder(handScene, 'gun');
}

export function posePeaceVHand(handScene) {
  applyScissorsPose(handScene);
  return prepareHandHolder(handScene, 'v');
}

export function poseScissorsHand(handScene) {
  applyScissorsPose(handScene);
  return prepareHandHolder(handScene, 'scissors');
}

export function poseRockHand(handScene) {
  applyRockPose(handScene);
  return prepareHandHolder(handScene, 'rock');
}

export function posePaperHand(handScene) {
  applyPaperPose(handScene);
  return prepareHandHolder(handScene, 'paper');
}

/**
 * Builds a glossy sculpted 3D heart that floats gently above the pinched thumb/index tips.
 */
export function buildHeartBadge() {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.22);
  shape.bezierCurveTo(0.02, -0.18, 0.26, -0.02, 0.26, 0.14);
  shape.bezierCurveTo(0.26, 0.27, 0.14, 0.34, 0.04, 0.26);
  shape.bezierCurveTo(0.01, 0.24, 0, 0.21, 0, 0.19);
  shape.bezierCurveTo(0, 0.21, -0.01, 0.24, -0.04, 0.26);
  shape.bezierCurveTo(-0.14, 0.34, -0.26, 0.27, -0.26, 0.14);
  shape.bezierCurveTo(-0.26, -0.02, -0.02, -0.18, 0, -0.22);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.045,
    bevelSize: 0.035,
    bevelSegments: 5,
    curveSegments: 16,
  });
  geo.center();

  const mat = new THREE.MeshStandardMaterial({
    color: 0xff2d6b,
    emissive: 0x6b0b2a,
    emissiveIntensity: 0.45,
    roughness: 0.22,
    metalness: 0.12,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'heartBadge';
  mesh.position.set(-0.18, 1.25, 0.65);
  return mesh;
}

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

function addSkinSegment(parent, radius, length, material) {
  const geo = new THREE.CapsuleGeometry(radius, Math.max(0.01, length), 10, 16);
  const mesh = new THREE.Mesh(geo, material);
  parent.add(mesh);
  return mesh;
}

function buildCurledFinger(name, { x, y, scale, skinMat, creaseMat, nailMat }) {
  const group = new THREE.Group();
  group.name = name;
  group.position.set(x, y, -0.02);

  // MCP knuckle mound
  const knuckle = new THREE.Mesh(new THREE.SphereGeometry(0.12 * scale, 12, 12), skinMat);
  group.add(knuckle);

  // Proximal phalanx extending forward (+Z)
  const prox = new THREE.Group();
  prox.rotation.x = 1.42;
  const proxMesh = addSkinSegment(prox, 0.112 * scale, 0.22 * scale, skinMat);
  proxMesh.position.y = 0.14 * scale;
  group.add(prox);

  // Subtle knuckle crease shadow under bend
  const pip = new THREE.Mesh(new THREE.SphereGeometry(0.11 * scale, 10, 10), creaseMat);
  pip.position.set(0, 0.02 * scale, 0.28 * scale);
  group.add(pip);

  // Middle + distal curled snugly into palm (+Z, -Y)
  const curl = new THREE.Group();
  curl.position.set(0, 0.02 * scale, 0.30 * scale);
  curl.rotation.x = 2.86;
  const midMesh = addSkinSegment(curl, 0.102 * scale, 0.22 * scale, skinMat);
  midMesh.position.y = 0.14 * scale;

  // Natural fingernail visible at the curled fingertip
  const nail = new THREE.Mesh(
    new THREE.SphereGeometry(0.068 * scale, 10, 8),
    nailMat,
  );
  nail.scale.set(1.05, 1.25, 0.35);
  nail.position.set(0, 0.25 * scale, -0.08 * scale);
  curl.add(nail);

  group.add(curl);
  return group;
}

/**
 * Builds a natural skin-toned 3D middle-finger hand mounted above a compass direction ring.
 * Default local forward direction is -Z (back of hand & radar arrow point toward -Z; palm faces +Z).
 */
export function buildHandRig() {
  const rig = new THREE.Group();
  rig.name = 'targetRig';

  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xe6ac88,
    roughness: 0.62,
    metalness: 0.02,
  });

  const creaseMat = new THREE.MeshStandardMaterial({
    color: 0xd0926e,
    roughness: 0.72,
    metalness: 0.0,
  });

  const nailMat = new THREE.MeshStandardMaterial({
    color: 0xf7dcd0,
    roughness: 0.32,
    metalness: 0.04,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: COLOR_LOCKED.clone(),
    emissive: COLOR_LOCKED.clone(),
    emissiveIntensity: 0.85,
    metalness: 0.15,
    roughness: 0.3,
  });

  const radarRingMat = new THREE.MeshBasicMaterial({
    color: COLOR_RADAR_BASE.clone(),
    transparent: true,
    opacity: 0.62,
  });

  const accentWireMat = new THREE.MeshBasicMaterial({
    color: COLOR_LOCKED.clone(),
    transparent: true,
    opacity: 0.85,
  });

  const handPivot = new THREE.Group();
  handPivot.name = 'handPivot';
  handPivot.position.set(0, 0.15, 0);

  // Fallback procedural hand standing straight upright (+Y) with back facing target (-Z)
  const fallbackHand = new THREE.Group();
  fallbackHand.name = 'fallbackHand';

  // Sculpted organic palm & wrist
  const palm = new THREE.Group();
  palm.name = 'palm';

  const palmMain = new THREE.Mesh(new THREE.SphereGeometry(0.56, 20, 18), skinMat);
  palmMain.scale.set(0.98, 0.94, 0.44);
  palmMain.position.set(-0.04, -0.05, 0);
  palm.add(palmMain);

  // Soft knuckle ridge across top of palm
  const knuckleRidge = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.68, 8, 14), skinMat);
  knuckleRidge.rotation.z = Math.PI / 2;
  knuckleRidge.scale.set(1, 1, 0.85);
  knuckleRidge.position.set(-0.04, 0.33, -0.02);
  palm.add(knuckleRidge);

  // Thenar (thumb-side) & hypothenar (pinky-side) palm mounds
  const thenarPad = new THREE.Mesh(new THREE.SphereGeometry(0.30, 14, 14), skinMat);
  thenarPad.scale.set(0.92, 1.16, 0.76);
  thenarPad.position.set(0.32, -0.22, 0.11);
  palm.add(thenarPad);

  const hypoPad = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 14), skinMat);
  hypoPad.scale.set(0.82, 1.2, 0.72);
  hypoPad.position.set(-0.38, -0.18, 0.08);
  palm.add(hypoPad);

  // Subtle palm hollow crease
  const palmHollow = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 12), creaseMat);
  palmHollow.scale.set(1.1, 0.9, 0.25);
  palmHollow.position.set(-0.05, -0.08, 0.18);
  palm.add(palmHollow);

  const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.32, 0.48, 18), skinMat);
  wrist.position.set(-0.02, -0.64, -0.01);
  palm.add(wrist);

  fallbackHand.add(palm);

  // Extended upright middle finger along +Y (becomes -Z after fallbackHand rotation)
  const middleFinger = new THREE.Group();
  middleFinger.name = 'middleFinger';
  middleFinger.position.set(0.02, 0.41, -0.02);

  const midKnuckle = new THREE.Mesh(new THREE.SphereGeometry(0.145, 14, 14), skinMat);
  middleFinger.add(midKnuckle);

  const phalanx1 = addSkinSegment(middleFinger, 0.132, 0.34, skinMat);
  phalanx1.position.y = 0.24;

  const pipBump = new THREE.Mesh(new THREE.SphereGeometry(0.134, 12, 12), creaseMat);
  pipBump.scale.set(1.02, 0.75, 1.02);
  pipBump.position.y = 0.47;
  middleFinger.add(pipBump);

  const phalanx2 = addSkinSegment(middleFinger, 0.122, 0.28, skinMat);
  phalanx2.position.y = 0.68;

  const dipBump = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 12), creaseMat);
  dipBump.scale.set(1.02, 0.72, 1.02);
  dipBump.position.y = 0.88;
  middleFinger.add(dipBump);

  const phalanx3 = addSkinSegment(middleFinger, 0.11, 0.20, skinMat);
  phalanx3.position.y = 1.05;

  // Natural curved fingernail on back (-Z) of fingertip
  const midNail = new THREE.Mesh(new THREE.SphereGeometry(0.082, 12, 10), nailMat);
  midNail.scale.set(0.95, 1.35, 0.32);
  midNail.position.set(0, 1.13, -0.095);
  middleFinger.add(midNail);

  fallbackHand.add(middleFinger);

  // Curled index, ring, pinky fingers
  fallbackHand.add(
    buildCurledFinger('indexFinger', { x: 0.29, y: 0.39, scale: 1.0, skinMat, creaseMat, nailMat }),
  );
  fallbackHand.add(
    buildCurledFinger('ringFinger', { x: -0.24, y: 0.37, scale: 0.96, skinMat, creaseMat, nailMat }),
  );
  fallbackHand.add(
    buildCurledFinger('pinkyFinger', { x: -0.46, y: 0.31, scale: 0.82, skinMat, creaseMat, nailMat }),
  );

  // Wrapped natural thumb across front (+Z) of curled index/middle fingers
  const thumb = new THREE.Group();
  thumb.name = 'thumb';
  thumb.position.set(0.48, -0.06, 0.11);

  const thumbBase = new THREE.Group();
  thumbBase.rotation.set(0.45, -0.25, 0.42);
  const thumbSeg1 = addSkinSegment(thumbBase, 0.132, 0.24, skinMat);
  thumbSeg1.position.y = 0.18;
  thumb.add(thumbBase);

  const thumbTip = new THREE.Group();
  thumbTip.position.set(-0.15, 0.30, 0.18);
  thumbTip.rotation.set(0.15, -0.1, 1.25);
  const thumbSeg2 = addSkinSegment(thumbTip, 0.116, 0.20, skinMat);
  thumbSeg2.position.y = 0.14;

  const thumbNail = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), nailMat);
  thumbNail.scale.set(1.0, 1.25, 0.32);
  thumbNail.position.set(0, 0.22, -0.092);
  thumbTip.add(thumbNail);

  thumb.add(thumbTip);
  fallbackHand.add(thumb);
  handPivot.add(fallbackHand);

  const heartBadge = buildHeartBadge();
  heartBadge.visible = false;
  handPivot.add(heartBadge);

  rig.add(handPivot);

  // Minimal direction compass ring under the upright hand pointing along -Z
  const radarRing = new THREE.Group();
  radarRing.name = 'radarRing';
  radarRing.position.set(0, -0.82, 0);

  const outerTorus = new THREE.Mesh(new THREE.TorusGeometry(1.36, 0.022, 10, 64), accentMat);
  outerTorus.rotation.x = Math.PI / 2;
  radarRing.add(outerTorus);

  const innerTorus = new THREE.Mesh(new THREE.TorusGeometry(0.98, 0.012, 8, 48), radarRingMat);
  innerTorus.rotation.x = Math.PI / 2;
  radarRing.add(innerTorus);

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
  rig.userData.fallbackHand = fallbackHand;
  rig.userData.heartBadge = heartBadge;
  return rig;
}

const _pBase = new THREE.Vector3();
const _pTip = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _orthoU = new THREE.Vector3();
const _orthoV = new THREE.Vector3();
const _corner = new THREE.Vector3();
const _fallbackBox = new THREE.Box3();
const _altUp = new THREE.Vector3(0, 1, 0);
const _altRight = new THREE.Vector3(1, 0, 0);

/**
 * Projects ONLY the middle-finger shaft and tip into a tight CSS pixel rectangle so
 * pixel mosaic covers just the middle finger across all 3D yaw, pitch, and roll poses.
 */
export function projectMiddleFingerScreenRect(handPivot, camera, viewWidth, viewHeight) {
  if (!handPivot || !camera || viewWidth <= 0 || viewHeight <= 0) return null;

  const proxBone = handPivot.getObjectByName('middle-finger-phalanx-proximal');
  const tipBone = handPivot.getObjectByName('middle-finger-tip');

  if (proxBone && tipBone) {
    proxBone.getWorldPosition(_pBase);
    tipBone.getWorldPosition(_pTip);
  } else {
    const fallbackFinger = handPivot.getObjectByName('middleFinger');
    if (!fallbackFinger) return null;
    _fallbackBox.setFromObject(fallbackFinger);
    if (_fallbackBox.isEmpty()) return null;
    _pBase.set(
      (_fallbackBox.min.x + _fallbackBox.max.x) * 0.5,
      _fallbackBox.min.y,
      (_fallbackBox.min.z + _fallbackBox.max.z) * 0.5,
    );
    _pTip.set(_pBase.x, _fallbackBox.max.y, _pBase.z);
  }

  _axis.subVectors(_pTip, _pBase);
  const len = _axis.length();
  if (len < 1e-4) return null;
  _axis.divideScalar(len);

  // Start slightly above knuckle so the fist stays crisp, and extend slightly past tip bone for fingertip cap
  _pBase.addScaledVector(_axis, len * 0.1);
  _pTip.addScaledVector(_axis, 0.14);

  const ref = Math.abs(_axis.dot(_altUp)) < 0.9 ? _altUp : _altRight;
  _orthoU.crossVectors(_axis, ref).normalize();
  _orthoV.crossVectors(_axis, _orthoU).normalize();

  const radius = 0.17;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const end of [_pBase, _pTip]) {
    for (const su of [-radius, radius]) {
      for (const sv of [-radius, radius]) {
        _corner
          .copy(end)
          .addScaledVector(_orthoU, su)
          .addScaledVector(_orthoV, sv)
          .project(camera);
        if (_corner.z > 1 || !Number.isFinite(_corner.x) || !Number.isFinite(_corner.y)) {
          return null;
        }
        const sx = (_corner.x * 0.5 + 0.5) * viewWidth;
        const sy = (0.5 - _corner.y * 0.5) * viewHeight;
        if (sx < minX) minX = sx;
        if (sx > maxX) maxX = sx;
        if (sy < minY) minY = sy;
        if (sy > maxY) maxY = sy;
      }
    }
  }

  const pad = 4;
  const x = Math.max(0, Math.floor(minX - pad));
  const y = Math.max(0, Math.floor(minY - pad));
  const right = Math.min(viewWidth, Math.ceil(maxX + pad));
  const bottom = Math.min(viewHeight, Math.ceil(maxY + pad));
  const width = right - x;
  const height = bottom - y;
  if (width < 4 || height < 4) return null;

  return { x, y, width, height };
}

export function createRadarScene(
  canvas,
  {
    mosaicCanvas = null,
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
  renderer.setClearColor?.(0x000000, 0);
  renderer.setPixelRatio(Math.min(globalThis.window?.devicePixelRatio || 1, 2));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 40);
  fitCameraToRig(camera, 1);

  // Warm studio 3-point lighting for natural 3D skin shading
  scene.add(new THREE.HemisphereLight(0xfff5ec, 0x2a3530, 1.15));

  const keyLight = new THREE.DirectionalLight(0xfff4e8, 1.55);
  keyLight.position.set(2.4, 4.2, 3.8);
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.65);
  fillLight.position.set(-3.0, 1.5, 2.2);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0xffffff, 0.7);
  rimLight.position.set(-1.5, 2.4, -3.5);
  scene.add(rimLight);

  const rig = buildHandRig();
  rig.visible = false;
  scene.add(rig);

  let rafId = null;
  let lastTime = 0;
  let elapsed = 0;
  let viewportWidth = 0;
  let viewportHeight = 0;
  const currentQuat = new THREE.Quaternion();
  const desiredQuat = new THREE.Quaternion();
  const mosaicCtx = mosaicCanvas?.getContext?.('2d') ?? null;
  let isVisible = false;
  let isOnTarget = false;
  let mosaicEnabled = false;
  let activeGesture = 'middle';
  let loadedHandScene = null;
  let loadedHandHolder = null;
  let restBoneState = null;
  let destroyed = false;

  const applyActiveAccentColor = () => {
    const palette = GESTURE_ACCENT_COLORS[activeGesture] ?? GESTURE_ACCENT_COLORS.middle;
    const targetColor = isOnTarget ? palette.onTarget : palette.locked;
    for (const mat of rig.userData.accentMaterials) {
      mat.color.copy(targetColor);
      if (mat.emissive) mat.emissive.copy(targetColor);
    }
  };

  const applyActiveHandPose = () => {
    rig.userData.handPivot.rotation.x = activeGesture === 'heart' ? -0.58 : 0;
    if (!loadedHandScene || !restBoneState) return;
    restoreBoneRestState(loadedHandScene, restBoneState);
    const applyPose = GESTURE_POSE_APPLIERS[activeGesture] ?? GESTURE_POSE_APPLIERS.middle;
    applyPose(loadedHandScene);
    if (loadedHandHolder) {
      configureHolderForGesture(loadedHandHolder, activeGesture);
    }
  };

  if (!customRenderer) {
    new GLTFLoader().load(
      handGlbUrl,
      (gltf) => {
        if (destroyed) {
          disposeSubtree(gltf.scene);
          return;
        }
        restBoneState = captureBoneRestState(gltf.scene);
        loadedHandScene = gltf.scene;
        loadedHandHolder = prepareHandHolder(loadedHandScene, activeGesture);
        applyActiveHandPose();

        const handPivot = rig.userData.handPivot;
        if (rig.userData.fallbackHand) {
          handPivot.remove(rig.userData.fallbackHand);
          disposeSubtree(rig.userData.fallbackHand);
          rig.userData.fallbackHand = null;
        }
        handPivot.add(loadedHandHolder);
      },
      undefined,
      () => {
        // Keep procedural fallback hand if GLB load fails
      },
    );
  }

  const setOnTarget = (onTarget) => {
    const next = Boolean(onTarget);
    if (next === isOnTarget) return;
    isOnTarget = next;
    applyActiveAccentColor();
  };

  const hideMosaic = () => {
    if (mosaicCanvas) {
      mosaicCanvas.style.display = 'none';
    }
  };

  const setGesture = (gesture) => {
    const next = Object.hasOwn(GESTURE_POSE_APPLIERS, gesture) ? gesture : 'middle';
    if (next === activeGesture) return;
    activeGesture = next;
    if (rig.userData.heartBadge) {
      rig.userData.heartBadge.visible = activeGesture === 'heart';
    }
    applyActiveHandPose();
    applyActiveAccentColor();
    if (activeGesture !== 'middle') {
      hideMosaic();
    }
  };

  const updateMiddleFingerMosaic = () => {
    if (
      activeGesture !== 'middle' ||
      !isVisible ||
      !mosaicEnabled ||
      !mosaicCanvas ||
      !mosaicCtx ||
      !canvas ||
      viewportWidth <= 0 ||
      viewportHeight <= 0 ||
      canvas.width <= 0 ||
      canvas.height <= 0
    ) {
      hideMosaic();
      return;
    }

    rig.updateMatrixWorld(true);
    const rect = projectMiddleFingerScreenRect(
      rig.userData.handPivot,
      camera,
      viewportWidth,
      viewportHeight,
    );
    if (!rect) {
      hideMosaic();
      return;
    }

    const blockPx = 9;
    const cols = Math.max(4, Math.round(rect.width / blockPx));
    const rows = Math.max(5, Math.round(rect.height / blockPx));
    if (mosaicCanvas.width !== cols) mosaicCanvas.width = cols;
    if (mosaicCanvas.height !== rows) mosaicCanvas.height = rows;

    mosaicCanvas.style.display = 'block';
    mosaicCanvas.style.left = `${rect.x}px`;
    mosaicCanvas.style.top = `${rect.y}px`;
    mosaicCanvas.style.width = `${rect.width}px`;
    mosaicCanvas.style.height = `${rect.height}px`;

    const scaleX = canvas.width / viewportWidth;
    const scaleY = canvas.height / viewportHeight;
    mosaicCtx.imageSmoothingEnabled = true;
    mosaicCtx.clearRect(0, 0, cols, rows);
    mosaicCtx.drawImage(
      canvas,
      rect.x * scaleX,
      rect.y * scaleY,
      rect.width * scaleX,
      rect.height * scaleY,
      0,
      0,
      cols,
      rows,
    );
  };

  const setMosaicEnabled = (enabled) => {
    mosaicEnabled = Boolean(enabled);
    if (!mosaicEnabled) {
      hideMosaic();
    }
  };

  const setVisible = (visible) => {
    const next = Boolean(visible);
    if (next === isVisible) return;
    isVisible = next;
    rig.visible = isVisible;
    if (isVisible) {
      currentQuat.copy(desiredQuat);
      rig.quaternion.copy(currentQuat);
    } else {
      hideMosaic();
    }
  };

  const setTargetQuaternion = (quat) => {
    if (
      !quat ||
      !Number.isFinite(quat.x) ||
      !Number.isFinite(quat.y) ||
      !Number.isFinite(quat.z) ||
      !Number.isFinite(quat.w)
    ) {
      return;
    }
    desiredQuat.copy(quat).normalize();
  };

  const resize = (width, height) => {
    if (destroyed || width <= 0 || height <= 0) return;
    viewportWidth = width;
    viewportHeight = height;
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
      const alpha = Math.min(1, dt * 12);
      currentQuat.slerp(desiredQuat, alpha);
      rig.quaternion.copy(currentQuat);
      rig.userData.handPivot.position.y = 0.15 + Math.sin(elapsed * 2.6) * 0.04;
      if (rig.userData.heartBadge && activeGesture === 'heart') {
        const pulse = 1 + Math.sin(elapsed * 4.4) * 0.08;
        rig.userData.heartBadge.scale.setScalar(pulse);
        rig.userData.heartBadge.position.y = 1.25 + Math.sin(elapsed * 3.2) * 0.04;
      }
      renderer.render(scene, camera);
      updateMiddleFingerMosaic();
    } else {
      renderer.clear();
      hideMosaic();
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
    hideMosaic();
    disposeSubtree(rig);
    renderer.dispose();
  };

  return {
    setVisible,
    setTargetQuaternion,
    setGesture,
    setMosaicEnabled,
    setOnTarget,
    resize,
    start,
    stop,
    destroy,
  };
}
