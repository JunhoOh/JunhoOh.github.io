import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  buildHandRig,
  buildHeartBadge,
  fitCameraToRig,
  createRadarScene,
  poseMiddleFingerHand,
  poseFingerHeartHand,
  poseThumbsUpHand,
  poseFingerGunHand,
  posePeaceVHand,
  poseScissorsHand,
  poseRockHand,
  posePaperHand,
  projectMiddleFingerScreenRect,
} from '../src/scene.js';

describe('buildHandRig', () => {
  it('constructs upright palm, five named fingers pointing up (+Y), and radar arrow along -Z', () => {
    const rig = buildHandRig();
    expect(rig.name).toBe('targetRig');

    const handPivot = rig.getObjectByName('handPivot');
    const radarRing = rig.getObjectByName('radarRing');
    const arrow = rig.getObjectByName('directionArrow');
    expect(handPivot).toBeTruthy();
    expect(radarRing).toBeTruthy();
    expect(arrow).toBeTruthy();

    // Hand stands upright (not lying down)
    expect(Math.abs(handPivot.rotation.x)).toBeLessThan(0.1);

    // Direction arrow sits on the -Z (forward/target) side of the radar ring
    expect(arrow.position.z).toBeLessThan(-0.5);

    // Middle finger extends straight up (+Y) taller than curled index/ring/pinky fingers
    rig.updateMatrixWorld(true);
    const maxY = (name) => {
      const obj = handPivot.getObjectByName(name);
      expect(obj).toBeTruthy();
      return new THREE.Box3().setFromObject(obj).max.y;
    };
    const middleTop = maxY('middleFinger');
    expect(middleTop).toBeGreaterThan(maxY('indexFinger') + 0.5);
    expect(middleTop).toBeGreaterThan(maxY('ringFinger') + 0.5);
    expect(middleTop).toBeGreaterThan(maxY('pinkyFinger') + 0.5);
    expect(handPivot.getObjectByName('thumb')).toBeTruthy();
    expect(handPivot.getObjectByName('palm')).toBeTruthy();
  });

  it('exposes accent materials for on-target color highlight', () => {
    const rig = buildHandRig();
    expect(Array.isArray(rig.userData.accentMaterials)).toBe(true);
    expect(rig.userData.accentMaterials.length).toBeGreaterThan(0);
  });

  it('keeps entire rig including directionArrow inside viewport on portrait and landscape aspects at all yaws and pitches', () => {
    const rig = buildHandRig();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 40);
    const aspects = [0.48, 0.56, 0.61, 1.0, 1.6];
    const orientations = [
      new THREE.Euler(0, 0, 0),
      new THREE.Euler(0, Math.PI / 2, 0),
      new THREE.Euler(0, -Math.PI / 2, 0),
      new THREE.Euler(0, Math.PI, 0),
      new THREE.Euler(Math.PI / 4, 0, 0),
      new THREE.Euler(-Math.PI / 4, 0, 0),
      new THREE.Euler(Math.PI / 2, 0, 0),
    ];

    for (const aspect of aspects) {
      fitCameraToRig(camera, aspect);
      camera.updateMatrixWorld(true);
      for (const euler of orientations) {
        rig.quaternion.setFromEuler(euler);
        rig.updateMatrixWorld(true);

        const points = [];
        rig.traverse((obj) => {
          if (!obj.isMesh) return;
          obj.geometry.computeBoundingBox();
          const box = obj.geometry.boundingBox;
          for (const x of [box.min.x, box.max.x]) {
            for (const y of [box.min.y, box.max.y]) {
              for (const z of [box.min.z, box.max.z]) {
                points.push(new THREE.Vector3(x, y, z).applyMatrix4(obj.matrixWorld));
              }
            }
          }
        });

        for (const pt of points) {
          const ndc = pt.clone().project(camera);
          expect(Math.abs(ndc.x)).toBeLessThanOrEqual(0.95);
          expect(Math.abs(ndc.y)).toBeLessThanOrEqual(0.95);
        }
      }
    }
  });

  it('does not bypass smooth 3D slerp when setVisible(true) is called repeatedly while locked', () => {
    const frames = [];
    let renderedScene = null;
    const stubRenderer = {
      shadowMap: { enabled: true },
      setPixelRatio: vi.fn(),
      setSize: vi.fn(),
      render: vi.fn((scene) => {
        renderedScene = scene;
      }),
      clear: vi.fn(),
      dispose: vi.fn(),
    };
    const ctrl = createRadarScene(null, {
      renderer: stubRenderer,
      requestFrame: (cb) => {
        frames.push(cb);
        return frames.length;
      },
      cancelFrame: vi.fn(),
    });

    ctrl.start();
    ctrl.setTargetQuaternion(new THREE.Quaternion());
    ctrl.setVisible(true);
    frames.shift()(16);
    const rig = renderedScene.getObjectByName('targetRig');
    expect(rig.quaternion.angleTo(new THREE.Quaternion())).toBeCloseTo(0, 4);

    // Repeated sensor update with both yaw & pitch calls setTargetQuaternion + setVisible(true)
    const targetQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 4, -Math.PI / 2, 0, 'YXZ'));
    ctrl.setTargetQuaternion(targetQ);
    ctrl.setVisible(true);
    frames.shift()(32); // 16ms later -> smoothly slerps toward targetQ, does NOT snap straight there
    const angleFromStart = rig.quaternion.angleTo(new THREE.Quaternion());
    const angleToTarget = rig.quaternion.angleTo(targetQ);
    expect(angleFromStart).toBeGreaterThan(0.05);
    expect(angleToTarget).toBeGreaterThan(0.2);

    ctrl.destroy();
  });

  it('renders a natural non-cyber hand without wireframe meshes on handPivot', () => {
    const rig = buildHandRig();
    const handPivot = rig.getObjectByName('handPivot');
    let wireframeCount = 0;
    handPivot.traverse((obj) => {
      if (obj.isMesh && obj.material?.wireframe) wireframeCount += 1;
    });
    expect(wireframeCount).toBe(0);
  });

  it('slerps pitch smoothly when phone tilts up or down', () => {
    const frames = [];
    let renderedScene = null;
    const stubRenderer = {
      shadowMap: { enabled: true },
      setPixelRatio: vi.fn(),
      setSize: vi.fn(),
      render: vi.fn((scene) => {
        renderedScene = scene;
      }),
      clear: vi.fn(),
      dispose: vi.fn(),
    };
    const ctrl = createRadarScene(null, {
      renderer: stubRenderer,
      requestFrame: (cb) => {
        frames.push(cb);
        return frames.length;
      },
      cancelFrame: vi.fn(),
    });

    ctrl.start();
    ctrl.setTargetQuaternion(new THREE.Quaternion());
    ctrl.setVisible(true);
    frames.shift()(16);

    const pitchDownQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 3);
    ctrl.setTargetQuaternion(pitchDownQ);
    frames.shift()(32);
    const rig = renderedScene.getObjectByName('targetRig');
    const fingerDir = new THREE.Vector3(0, 1, 0).applyQuaternion(rig.quaternion);
    expect(fingerDir.z).toBeGreaterThan(0.05);
    expect(fingerDir.z).toBeLessThan(Math.sin(Math.PI / 3));

    ctrl.destroy();
  });

  it('poses the real W3C hand-right.glb upright (+Y) with back facing target (-Z) and index tucked under thumb', async () => {
    const buf = readFileSync(resolve(process.cwd(), 'src/assets/hand-right.glb'));
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const gltf = await new Promise((res, rej) => new GLTFLoader().parse(ab, '', res, rej));

    const posed = poseMiddleFingerHand(gltf.scene);
    posed.updateMatrixWorld(true);

    const wp = (name) => {
      const obj = posed.getObjectByName(name);
      expect(obj).toBeTruthy();
      return obj.getWorldPosition(new THREE.Vector3());
    };

    const wrist = wp('wrist');
    const midProx = wp('middle-finger-phalanx-proximal');
    const midTip = wp('middle-finger-tip');
    const idxMid = wp('index-finger-phalanx-intermediate');
    const idxTip = wp('index-finger-tip');
    const ringMid = wp('ring-finger-phalanx-intermediate');
    const ringTip = wp('ring-finger-tip');
    const pinkyTip = wp('pinky-finger-tip');
    const thumbDistal = wp('thumb-phalanx-distal');
    const thumbTip = wp('thumb-tip');

    // Middle finger stands straight UP (+Y) at natural human proportion (not over-elongated)
    expect(midTip.y).toBeGreaterThan(wrist.y + 1.5);
    expect(midTip.y - midProx.y).toBeGreaterThan(0.65);
    expect(midTip.y - midProx.y).toBeLessThan(0.85);
    expect(midTip.y).toBeGreaterThan(idxMid.y + 0.7);
    expect(midTip.y).toBeGreaterThan(ringTip.y + 1.0);
    expect(midTip.y).toBeGreaterThan(pinkyTip.y + 1.0);
    expect(Math.abs(midTip.z - midProx.z)).toBeLessThan(0.15);

    // Palm faces viewer (+Z) while back of hand faces target (-Z)
    expect(idxMid.z).toBeGreaterThan(wrist.z + 0.4);
    expect(ringMid.z).toBeGreaterThan(wrist.z + 0.4);
    expect(thumbTip.z).toBeGreaterThan(wrist.z + 0.4);

    // Index finger is tucked cleanly underneath while the thumb presses over the front/top of it
    expect(thumbDistal.z).toBeGreaterThan(idxMid.z);
    expect(thumbTip.z).toBeGreaterThan(idxTip.z);
    expect(thumbTip.y).toBeGreaterThan(idxTip.y);

    // Material converted from default gray to warm non-wireframe skin tone
    const mesh = posed.getObjectByName('r_handMeshNode');
    expect(mesh.material.wireframe).toBe(false);
    expect(mesh.material.color.getHex()).not.toBe(0xbcbcbc);
  });

  it('projects a tight screen rectangle covering only the middle finger (excluding wrist/palm)', async () => {
    const buf = readFileSync(resolve(process.cwd(), 'src/assets/hand-right.glb'));
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const gltf = await new Promise((res, rej) => new GLTFLoader().parse(ab, '', res, rej));

    const handPivot = new THREE.Group();
    handPivot.position.set(0, 0.15, 0);
    const posed = poseMiddleFingerHand(gltf.scene);
    handPivot.add(posed);
    handPivot.updateMatrixWorld(true);

    const camera = new THREE.PerspectiveCamera(42, 390 / 640, 0.1, 40);
    fitCameraToRig(camera, 390 / 640);
    camera.updateMatrixWorld(true);

    const rect = projectMiddleFingerScreenRect(handPivot, camera, 390, 640);
    expect(rect).toBeTruthy();
    expect(rect.width).toBeGreaterThan(15);
    expect(rect.width).toBeLessThan(140);
    expect(rect.height).toBeGreaterThan(25);
    expect(rect.height).toBeLessThan(200);

    // Wrist sits below the middle-finger mosaic box
    const wristWorld = posed.getObjectByName('wrist').getWorldPosition(new THREE.Vector3());
    const wristNdc = wristWorld.project(camera);
    const wristScreenY = (1 - wristNdc.y) * 0.5 * 640;
    expect(rect.y + rect.height).toBeLessThan(wristScreenY);
  });

  it('draws pixel mosaic on mosaicCanvas only when setMosaicEnabled(true) and locked', () => {
    const frames = [];
    const drawImage = vi.fn();
    const clearRect = vi.fn();
    const mosaicCanvas = {
      width: 0,
      height: 0,
      style: { display: 'none', left: '', top: '', width: '', height: '' },
      getContext: () => ({ drawImage, clearRect, imageSmoothingEnabled: false }),
    };
    const stubCanvas = { width: 780, height: 1280 };
    const stubRenderer = {
      shadowMap: { enabled: true },
      setClearColor: vi.fn(),
      setPixelRatio: vi.fn(),
      setSize: vi.fn(),
      render: vi.fn(),
      clear: vi.fn(),
      dispose: vi.fn(),
    };
    const ctrl = createRadarScene(stubCanvas, {
      mosaicCanvas,
      renderer: stubRenderer,
      requestFrame: (cb) => {
        frames.push(cb);
        return frames.length;
      },
      cancelFrame: vi.fn(),
    });

    ctrl.resize(390, 640);
    ctrl.start();
    ctrl.setVisible(true);
    frames.shift()(16);
    expect(mosaicCanvas.style.display).toBe('none');
    expect(drawImage).not.toHaveBeenCalled();

    ctrl.setMosaicEnabled(true);
    frames.shift()(32);
    expect(mosaicCanvas.style.display).toBe('block');
    expect(drawImage).toHaveBeenCalledTimes(1);

    ctrl.setMosaicEnabled(false);
    frames.shift()(48);
    expect(mosaicCanvas.style.display).toBe('none');

    ctrl.destroy();
  });

  it('poses hand-right.glb to match the first-person right-hand finger heart view (첨부2)', async () => {
    const buf = readFileSync(resolve(process.cwd(), 'src/assets/hand-right.glb'));
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const gltf = await new Promise((res, rej) => new GLTFLoader().parse(ab, '', res, rej));

    const pivot = new THREE.Group();
    pivot.rotation.x = -0.58;
    const posed = poseFingerHeartHand(gltf.scene);
    pivot.add(posed);
    pivot.updateMatrixWorld(true);

    const wp = (name) => {
      const obj = posed.getObjectByName(name);
      expect(obj).toBeTruthy();
      return obj.getWorldPosition(new THREE.Vector3());
    };

    const wrist = wp('wrist');
    const thumbDistal = wp('thumb-phalanx-distal');
    const thumbTip = wp('thumb-tip');
    const idxMid = wp('index-finger-phalanx-intermediate');
    const idxDistal = wp('index-finger-phalanx-distal');
    const idxTip = wp('index-finger-tip');
    const midMid = wp('middle-finger-phalanx-intermediate');
    const ringMid = wp('ring-finger-phalanx-intermediate');
    const pinkyMid = wp('pinky-finger-phalanx-intermediate');

    // Pure unmirrored right hand turned into first-person radial view
    expect(posed.scale.x).toBe(1);

    // Index curves roundly behind thumb distal joint (snug skin contact) with ~1:1 exposed V lobes
    expect(thumbDistal.z - idxDistal.z).toBeGreaterThan(0.08);
    expect(thumbDistal.z - idxDistal.z).toBeLessThan(0.18);
    expect(thumbTip.z).toBeGreaterThan(idxTip.z + 0.05);
    expect(Math.abs(idxMid.y - thumbDistal.y)).toBeLessThan(0.06);
    expect(idxTip.y).toBeGreaterThan(idxMid.y);
    expect(thumbTip.y - idxTip.y).toBeGreaterThan(0.10);
    expect(thumbTip.y - idxTip.y).toBeLessThan(0.22);
    expect(thumbTip.x - idxTip.x).toBeGreaterThan(0.22);
    expect(thumbTip.x - idxTip.x).toBeLessThan(0.32);

    // 3 curled fingers tuck neatly on the LEFT side of the wrist, below thumb/index tips
    expect(midMid.x).toBeLessThan(wrist.x - 0.3);
    expect(ringMid.x).toBeLessThan(wrist.x - 0.3);
    expect(pinkyMid.x).toBeLessThan(wrist.x - 0.3);
    expect(thumbTip.y).toBeGreaterThan(midMid.y + 0.4);
    expect(idxTip.y).toBeGreaterThan(midMid.y + 0.3);

    // Sculpted 3D heart badge mesh is constructed cleanly
    const badge = buildHeartBadge();
    expect(badge.name).toBe('heartBadge');
    expect(badge.isMesh).toBe(true);
  });

  it('tilts handPivot forward, shows heartBadge, and suppresses mosaic in heart mode', () => {
    const frames = [];
    let renderedScene = null;
    const drawImage = vi.fn();
    const mosaicCanvas = {
      width: 0,
      height: 0,
      style: { display: 'none', left: '', top: '', width: '', height: '' },
      getContext: () => ({ drawImage, clearRect: vi.fn(), imageSmoothingEnabled: false }),
    };
    const stubRenderer = {
      shadowMap: { enabled: true },
      setClearColor: vi.fn(),
      setPixelRatio: vi.fn(),
      setSize: vi.fn(),
      render: vi.fn((scene) => {
        renderedScene = scene;
      }),
      clear: vi.fn(),
      dispose: vi.fn(),
    };
    const ctrl = createRadarScene({ width: 780, height: 1280 }, {
      mosaicCanvas,
      renderer: stubRenderer,
      requestFrame: (cb) => {
        frames.push(cb);
        return frames.length;
      },
      cancelFrame: vi.fn(),
    });

    ctrl.resize(390, 640);
    ctrl.start();
    ctrl.setGesture('heart');
    ctrl.setMosaicEnabled(true);
    ctrl.setVisible(true);
    frames.shift()(16);

    const heartBadge = renderedScene.getObjectByName('heartBadge');
    const handPivot = renderedScene.getObjectByName('handPivot');
    expect(heartBadge).toBeTruthy();
    expect(heartBadge.visible).toBe(true);
    expect(handPivot.rotation.x).toBeCloseTo(-0.58, 3);
    expect(mosaicCanvas.style.display).toBe('none');
    expect(drawImage).not.toHaveBeenCalled();

    ctrl.setGesture('good');
    frames.shift()(32);
    expect(heartBadge.visible).toBe(false);
    expect(handPivot.rotation.x).toBeCloseTo(0, 4);
    expect(mosaicCanvas.style.display).toBe('none');
    expect(drawImage).not.toHaveBeenCalled();

    const targetRig = renderedScene.getObjectByName('targetRig');
    expect(targetRig.userData.accentMaterials[0].color.getHex()).toBe(0xffb800);
    ctrl.setOnTarget(true);
    expect(targetRig.userData.accentMaterials[0].color.getHex()).toBe(0xffe066);

    ctrl.setOnTarget(false);
    ctrl.setGesture('gun');
    frames.shift()(40);
    expect(heartBadge.visible).toBe(false);
    expect(handPivot.rotation.x).toBeCloseTo(0, 4);
    expect(mosaicCanvas.style.display).toBe('none');
    expect(targetRig.userData.accentMaterials[0].color.getHex()).toBe(0x00d4ff);
    ctrl.setOnTarget(true);
    expect(targetRig.userData.accentMaterials[0].color.getHex()).toBe(0x7cebff);

    for (const [gesture, lockedHex, onTargetHex] of [
      ['v', 0x84ff4d, 0xc3ff9e],
      ['scissors', 0xa855f7, 0xd8b4fe],
      ['rock', 0xff7a29, 0xffb380],
      ['paper', 0x4f9eff, 0xa3ccff],
    ]) {
      ctrl.setOnTarget(false);
      ctrl.setGesture(gesture);
      frames.shift()(44);
      expect(heartBadge.visible).toBe(false);
      expect(handPivot.rotation.x).toBeCloseTo(0, 4);
      expect(mosaicCanvas.style.display).toBe('none');
      expect(targetRig.userData.accentMaterials[0].color.getHex()).toBe(lockedHex);
      ctrl.setOnTarget(true);
      expect(targetRig.userData.accentMaterials[0].color.getHex()).toBe(onTargetHex);
    }

    ctrl.setGesture('middle');
    frames.shift()(48);
    expect(heartBadge.visible).toBe(false);
    expect(handPivot.rotation.x).toBeCloseTo(0, 4);
    expect(mosaicCanvas.style.display).toBe('block');

    ctrl.destroy();
  });

  it('poses hand-right.glb into an upright forward-facing thumbs-up (good) fist', async () => {
    const buf = readFileSync(resolve(process.cwd(), 'src/assets/hand-right.glb'));
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const gltf = await new Promise((res, rej) => new GLTFLoader().parse(ab, '', res, rej));

    const posed = poseThumbsUpHand(gltf.scene);
    posed.updateMatrixWorld(true);

    const wp = (name) => {
      const obj = posed.getObjectByName(name);
      expect(obj).toBeTruthy();
      return obj.getWorldPosition(new THREE.Vector3());
    };

    const wrist = wp('wrist');
    const thumbProx = wp('thumb-phalanx-proximal');
    const thumbTip = wp('thumb-tip');
    const idxProx = wp('index-finger-phalanx-proximal');
    const idxMid = wp('index-finger-phalanx-intermediate');
    const midMid = wp('middle-finger-phalanx-intermediate');
    const ringMid = wp('ring-finger-phalanx-intermediate');
    const pinkyMid = wp('pinky-finger-phalanx-intermediate');

    // Thumb stands straight up (+Y) well above the curled fist
    expect(thumbTip.y).toBeGreaterThan(idxMid.y + 0.7);
    expect(Math.abs(thumbTip.x - thumbProx.x)).toBeLessThan(0.08);
    expect(Math.abs(thumbTip.z - thumbProx.z)).toBeLessThan(0.08);

    // Fist aims dead-straight forward toward target (-Z) ahead of viewer-side wrist (+Z)
    expect(idxProx.z).toBeLessThan(wrist.z - 0.8);
    expect(Math.abs(idxProx.x - wrist.x)).toBeLessThan(0.15);

    // All 4 curled fingers stack vertically from index (top) down to pinky (bottom)
    expect(idxMid.y).toBeGreaterThan(midMid.y + 0.1);
    expect(midMid.y).toBeGreaterThan(ringMid.y + 0.1);
    expect(ringMid.y).toBeGreaterThan(pinkyMid.y + 0.1);
  });

  it('poses hand-right.glb into a finger-gun (gun) with index aiming straight at target (-Z) and thumb up (+Y)', async () => {
    const buf = readFileSync(resolve(process.cwd(), 'src/assets/hand-right.glb'));
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const gltf = await new Promise((res, rej) => new GLTFLoader().parse(ab, '', res, rej));

    const posed = poseFingerGunHand(gltf.scene);
    posed.updateMatrixWorld(true);

    const wp = (name) => {
      const obj = posed.getObjectByName(name);
      expect(obj).toBeTruthy();
      return obj.getWorldPosition(new THREE.Vector3());
    };

    const thumbProx = wp('thumb-phalanx-proximal');
    const thumbTip = wp('thumb-tip');
    const idxProx = wp('index-finger-phalanx-proximal');
    const idxTip = wp('index-finger-tip');
    const midMid = wp('middle-finger-phalanx-intermediate');
    const ringMid = wp('ring-finger-phalanx-intermediate');
    const pinkyMid = wp('pinky-finger-phalanx-intermediate');

    // Index finger barrel extends straight forward along -Z toward the locked target
    expect(idxTip.z).toBeLessThan(idxProx.z - 0.7);
    expect(Math.abs(idxTip.x - idxProx.x)).toBeLessThan(0.1);
    expect(Math.abs(idxTip.y - idxProx.y)).toBeLessThan(0.1);

    // Thumb stands straight up (+Y) like a cocked hammer
    expect(thumbTip.y).toBeGreaterThan(idxTip.y + 0.7);
    expect(Math.abs(thumbTip.x - thumbProx.x)).toBeLessThan(0.08);

    // Middle, ring, and pinky curl neatly below the barrel
    expect(midMid.y).toBeLessThan(idxProx.y - 0.1);
    expect(midMid.y).toBeGreaterThan(ringMid.y + 0.1);
    expect(ringMid.y).toBeGreaterThan(pinkyMid.y + 0.1);
  });

  it('poses hand-right.glb for palm-forward V, forward-thrust scissors & paper, and clenched rock', async () => {
    const buf = readFileSync(resolve(process.cwd(), 'src/assets/hand-right.glb'));
    const loadFresh = () => {
      const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
      return new Promise((res, rej) => new GLTFLoader().parse(ab, '', res, rej));
    };
    const wp = (posed, name) => {
      const obj = posed.getObjectByName(name);
      expect(obj).toBeTruthy();
      return obj.getWorldPosition(new THREE.Vector3());
    };

    // Peace V: upright open V with palm facing forward toward target (-Z)
    const vPosed = posePeaceVHand((await loadFresh()).scene);
    vPosed.updateMatrixWorld(true);
    const vWrist = wp(vPosed, 'wrist');
    const vThumb = wp(vPosed, 'thumb-tip');
    const vIdx = wp(vPosed, 'index-finger-tip');
    const vMid = wp(vPosed, 'middle-finger-tip');
    const vRing = wp(vPosed, 'ring-finger-tip');
    expect(vIdx.y).toBeGreaterThan(vRing.y + 0.9);
    expect(vMid.y).toBeGreaterThan(vRing.y + 0.9);
    expect(vMid.x - vIdx.x).toBeGreaterThan(0.45);
    expect(vThumb.z).toBeLessThan(vWrist.z - 0.4);

    // Scissors (RPS): rotated right 90 + down 90 like good/gun so index & middle point straight forward (-Z)
    const scissorsPosed = poseScissorsHand((await loadFresh()).scene);
    scissorsPosed.updateMatrixWorld(true);
    const sWrist = wp(scissorsPosed, 'wrist');
    const sIdx = wp(scissorsPosed, 'index-finger-tip');
    const sMid = wp(scissorsPosed, 'middle-finger-tip');
    const sRing = wp(scissorsPosed, 'ring-finger-tip');
    expect(sIdx.z).toBeLessThan(sWrist.z - 1.4);
    expect(sMid.z).toBeLessThan(sWrist.z - 1.4);
    expect(sIdx.y - sMid.y).toBeGreaterThan(0.45);
    expect(sRing.z).toBeGreaterThan(sIdx.z + 0.8);

    // Rock: forward-facing fist matching good orientation (knuckles forward -Z ahead of wrist +Z, thumb tucked not upright)
    const rockPosed = poseRockHand((await loadFresh()).scene);
    rockPosed.updateMatrixWorld(true);
    const rWrist = wp(rockPosed, 'wrist');
    const rThumb = wp(rockPosed, 'thumb-tip');
    const rIdxProx = wp(rockPosed, 'index-finger-phalanx-proximal');
    const rIdxMid = wp(rockPosed, 'index-finger-phalanx-intermediate');
    const rMidMid = wp(rockPosed, 'middle-finger-phalanx-intermediate');
    const rRingMid = wp(rockPosed, 'ring-finger-phalanx-intermediate');
    const rPinkyMid = wp(rockPosed, 'pinky-finger-phalanx-intermediate');
    expect(rIdxProx.z).toBeLessThan(rWrist.z - 0.8);
    expect(Math.abs(rIdxProx.x - rWrist.x)).toBeLessThan(0.15);
    expect(rIdxMid.y).toBeGreaterThan(rMidMid.y + 0.1);
    expect(rMidMid.y).toBeGreaterThan(rRingMid.y + 0.1);
    expect(rRingMid.y).toBeGreaterThan(rPinkyMid.y + 0.1);
    expect(rThumb.y).toBeLessThan(rIdxProx.y + 0.35);

    // Paper (RPS): rotated right 90 + down 90 like scissors/good so open 5-finger fan extends straight forward (-Z)
    const paperPosed = posePaperHand((await loadFresh()).scene);
    paperPosed.updateMatrixWorld(true);
    const pWrist = wp(paperPosed, 'wrist');
    const pThumb = wp(paperPosed, 'thumb-tip');
    const pIdx = wp(paperPosed, 'index-finger-tip');
    const pMid = wp(paperPosed, 'middle-finger-tip');
    const pRing = wp(paperPosed, 'ring-finger-tip');
    const pPinky = wp(paperPosed, 'pinky-finger-tip');
    expect(pIdx.z).toBeLessThan(pWrist.z - 1.4);
    expect(pMid.z).toBeLessThan(pWrist.z - 1.4);
    expect(pRing.z).toBeLessThan(pWrist.z - 1.3);
    expect(pThumb.y).toBeGreaterThan(pIdx.y);
    expect(pIdx.y).toBeGreaterThan(pMid.y);
    expect(pMid.y).toBeGreaterThan(pRing.y);
    expect(pRing.y).toBeGreaterThan(pPinky.y);
    expect(pThumb.y - pPinky.y).toBeGreaterThan(1.4);
  });
});
