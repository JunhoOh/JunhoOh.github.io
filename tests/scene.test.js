import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { buildHandRig } from '../src/scene.js';

describe('buildHandRig', () => {
  it('constructs palm, five named fingers, forward tilt toward -Z, and radar arrow along -Z', () => {
    const rig = buildHandRig();
    expect(rig.name).toBe('targetRig');

    const handPivot = rig.getObjectByName('handPivot');
    const radarRing = rig.getObjectByName('radarRing');
    const arrow = rig.getObjectByName('directionArrow');
    expect(handPivot).toBeTruthy();
    expect(radarRing).toBeTruthy();
    expect(arrow).toBeTruthy();

    // Tilted slightly forward toward target (-Z): negative X rotation leans +Y toward -Z
    expect(handPivot.rotation.x).toBeLessThan(-0.15);
    expect(handPivot.rotation.x).toBeGreaterThan(-0.45);

    // Direction arrow sits on the -Z (forward/target) side of the radar ring
    expect(arrow.position.z).toBeLessThan(-0.5);

    // Middle finger extends significantly taller than curled index/ring/pinky fingers
    rig.updateMatrixWorld(true);
    const boxY = (name) => {
      const obj = handPivot.getObjectByName(name);
      expect(obj).toBeTruthy();
      return new THREE.Box3().setFromObject(obj).max.y;
    };
    const middleTop = boxY('middleFinger');
    expect(middleTop).toBeGreaterThan(boxY('indexFinger') + 0.5);
    expect(middleTop).toBeGreaterThan(boxY('ringFinger') + 0.5);
    expect(middleTop).toBeGreaterThan(boxY('pinkyFinger') + 0.5);
    expect(handPivot.getObjectByName('thumb')).toBeTruthy();
    expect(handPivot.getObjectByName('palm')).toBeTruthy();
  });

  it('exposes accent materials for on-target color highlight', () => {
    const rig = buildHandRig();
    expect(Array.isArray(rig.userData.accentMaterials)).toBe(true);
    expect(rig.userData.accentMaterials.length).toBeGreaterThan(0);
  });
});
