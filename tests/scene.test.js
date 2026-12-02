import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { buildHandRig, fitCameraToRig, createRadarScene, poseMiddleFingerHand } from '../src/scene.js';

describe('buildHandRig', () => {
  it('constructs palm, five named fingers pointing horizontally toward -Z, and radar arrow along -Z', () => {
    const rig = buildHandRig();
    expect(rig.name).toBe('targetRig');

    const handPivot = rig.getObjectByName('handPivot');
    const radarRing = rig.getObjectByName('radarRing');
    const arrow = rig.getObjectByName('directionArrow');
    expect(handPivot).toBeTruthy();
    expect(radarRing).toBeTruthy();
    expect(arrow).toBeTruthy();

    // Direction arrow sits on the -Z (forward/target) side of the radar ring
    expect(arrow.position.z).toBeLessThan(-0.5);

    // Middle finger extends furthest horizontally along -Z (pointing straight at target)
    rig.updateMatrixWorld(true);
    const minZ = (name) => {
      const obj = handPivot.getObjectByName(name);
      expect(obj).toBeTruthy();
      return new THREE.Box3().setFromObject(obj).min.z;
    };
    const middleFront = minZ('middleFinger');
    expect(middleFront).toBeLessThan(minZ('indexFinger') - 0.5);
    expect(middleFront).toBeLessThan(minZ('ringFinger') - 0.5);
    expect(middleFront).toBeLessThan(minZ('pinkyFinger') - 0.5);
    expect(handPivot.getObjectByName('thumb')).toBeTruthy();
    expect(handPivot.getObjectByName('palm')).toBeTruthy();
  });

  it('exposes accent materials for on-target color highlight', () => {
    const rig = buildHandRig();
    expect(Array.isArray(rig.userData.accentMaterials)).toBe(true);
    expect(rig.userData.accentMaterials.length).toBeGreaterThan(0);
  });

  it('keeps entire rig including directionArrow inside viewport on portrait and landscape aspects at all yaw angles', () => {
    const rig = buildHandRig();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 40);
    const aspects = [0.48, 0.56, 0.61, 1.0, 1.6];
    const yaws = [0, Math.PI / 2, -Math.PI / 2, Math.PI];

    for (const aspect of aspects) {
      fitCameraToRig(camera, aspect);
      camera.updateMatrixWorld(true);
      for (const yaw of yaws) {
        rig.rotation.y = yaw;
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

  it('does not bypass smooth yaw interpolation when setVisible(true) is called repeatedly while locked', () => {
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
    ctrl.setTargetDelta(0);
    ctrl.setVisible(true);
    frames.shift()(16);
    const rig = renderedScene.getObjectByName('targetRig');
    expect(rig.rotation.y).toBeCloseTo(0, 4);

    // Repeated sensor update calls setTargetDelta + setVisible(true)
    ctrl.setTargetDelta(Math.PI / 2);
    ctrl.setVisible(true);
    frames.shift()(32); // 16ms later -> should smoothly step, NOT snap straight to -PI/2
    expect(rig.rotation.y).toBeLessThan(-0.05);
    expect(rig.rotation.y).toBeGreaterThan(-Math.PI / 2 + 0.2);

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

  it('counter-rolls the rig smoothly when screen roll changes', () => {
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
    ctrl.setTargetDelta(0);
    ctrl.setDeviceRoll(0);
    ctrl.setVisible(true);
    frames.shift()(16);

    ctrl.setDeviceRoll(Math.PI / 6);
    frames.shift()(32);
    const rollGroup = renderedScene.getObjectByName('rollGroup');
    expect(rollGroup).toBeTruthy();
    expect(rollGroup.rotation.z).toBeGreaterThan(0.05);
    expect(rollGroup.rotation.z).toBeLessThan(Math.PI / 6);

    ctrl.destroy();
  });

  it('poses the real W3C hand-right.glb horizontally toward -Z with index curled over folded thumb', async () => {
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

    // Middle finger points horizontally straight along -Z (toward locked target)
    expect(midTip.z).toBeLessThan(wrist.z - 1.5);
    expect(midTip.z).toBeLessThan(idxMid.z - 0.7);
    expect(midTip.z).toBeLessThan(ringTip.z - 1.0);
    expect(midTip.z).toBeLessThan(pinkyTip.z - 1.0);
    expect(Math.abs(midTip.y - midProx.y)).toBeLessThan(0.15);

    // Palm faces up (+Y): curled knuckles and folded thumb sit above wrist/palm plane
    expect(idxMid.y).toBeGreaterThan(wrist.y + 0.4);
    expect(ringMid.y).toBeGreaterThan(wrist.y + 0.4);
    expect(thumbTip.y).toBeGreaterThan(wrist.y + 0.25);

    // Thumb is folded underneath and index finger arches cleanly over the thumb
    expect(idxMid.y).toBeGreaterThan(thumbDistal.y);
    expect(idxTip.y).toBeGreaterThan(thumbTip.y);

    // Material converted from default gray to warm non-wireframe skin tone
    const mesh = posed.getObjectByName('r_handMeshNode');
    expect(mesh.material.wireframe).toBe(false);
    expect(mesh.material.color.getHex()).not.toBe(0xbcbcbc);
  });
});
