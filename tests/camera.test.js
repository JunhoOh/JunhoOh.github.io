import { describe, it, expect, vi } from 'vitest';
import { createCameraController } from '../src/camera.js';

function createMockVideo() {
  return {
    srcObject: null,
    play: vi.fn().mockResolvedValue(undefined),
  };
}

function createMockStream() {
  const track = { stop: vi.fn() };
  return {
    track,
    getTracks: () => [track],
  };
}

describe('createCameraController', () => {
  it('requests rear camera (ideal: environment), attaches stream, and stops all tracks on off/destroy', async () => {
    const stream = createMockStream();
    const getUserMedia = vi.fn().mockResolvedValue(stream);
    const videoEl = createMockVideo();
    const ctrl = createCameraController({
      mediaDevices: { getUserMedia },
      videoEl,
    });

    expect(ctrl.getSnapshot().active).toBe(false);

    const onSnap = await ctrl.toggle();
    expect(getUserMedia).toHaveBeenCalledWith({
      video: { facingMode: { ideal: 'environment' } },
      audio: false,
    });
    expect(videoEl.srcObject).toBe(stream);
    expect(videoEl.play).toHaveBeenCalledTimes(1);
    expect(onSnap.active).toBe(true);
    expect(onSnap.status).toBe('on');

    const offSnap = await ctrl.toggle();
    expect(stream.track.stop).toHaveBeenCalledTimes(1);
    expect(videoEl.srcObject).toBeNull();
    expect(offSnap.active).toBe(false);
    expect(offSnap.status).toBe('off');
  });

  it('deduplicates concurrent start requests and stops tracks cleanly if destroyed mid-start', async () => {
    const stream = createMockStream();
    let resolveMedia;
    const getUserMedia = vi.fn(
      () =>
        new Promise((res) => {
          resolveMedia = res;
        }),
    );
    const videoEl = createMockVideo();
    const ctrl = createCameraController({ mediaDevices: { getUserMedia }, videoEl });

    const p1 = ctrl.start();
    const p2 = ctrl.start();
    expect(getUserMedia).toHaveBeenCalledTimes(1);

    ctrl.destroy();
    resolveMedia(stream);
    const [s1, s2] = await Promise.all([p1, p2]);
    expect(stream.track.stop).toHaveBeenCalledTimes(1);
    expect(s1.active).toBe(false);
    expect(s2.active).toBe(false);
  });

  it('reports error cleanly when camera API is unsupported or permission is denied', async () => {
    const unsupported = createCameraController({ mediaDevices: null, videoEl: createMockVideo() });
    const s1 = await unsupported.start();
    expect(s1.active).toBe(false);
    expect(s1.status).toBe('unsupported');

    const denied = createCameraController({
      mediaDevices: { getUserMedia: vi.fn().mockRejectedValue(new Error('Permission denied')) },
      videoEl: createMockVideo(),
    });
    const s2 = await denied.start();
    expect(s2.active).toBe(false);
    expect(s2.status).toBe('denied');
  });
});
