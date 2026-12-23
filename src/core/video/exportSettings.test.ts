import { describe, expect, it } from 'vitest';
import { estimateVideoSize, sizeName, videoBitrate, videoSizes } from './exportSettings';

const FPS = { num: 30, den: 1 };

describe('video export settings', () => {
  it('offers usual sizes in the shape of the canvas', () => {
    expect(videoSizes({ width: 1920, height: 1080 }).map(sizeName)).toEqual(['1920 × 1080 (1080p)', '3840 × 2160 (4K)', '2560 × 1440 (1440p)', '1280 × 720 (720p)', '854 × 480 (480p)']);
    expect(videoSizes({ width: 1080, height: 1920 })[1]).toEqual({ width: 2160, height: 3840 });
  });
  it('has even sides and stays within 4K for every shape', () => {
    for (const canvas of [{ width: 1080, height: 1350 }, { width: 2560, height: 1080 }, { width: 998, height: 418 }]) {
      for (const { width, height } of videoSizes(canvas).slice(1)) {
        expect([width % 2, height % 2, Math.max(width, height) <= 3840]).toEqual([0, 0, true]);
        expect(width / height).toBeCloseTo(canvas.width / canvas.height, 1);
      }
    }
  });
  it('spends more on larger and faster pictures', () => {
    expect(videoBitrate({ width: 1920, height: 1080 }, FPS, 'standard')).toBe(8_000_000);
    expect(videoBitrate({ width: 3840, height: 2160 }, FPS, 'standard')).toBe(32_000_000);
    expect(videoBitrate({ width: 1920, height: 1080 }, { num: 60, den: 1 }, 'standard') / 8e6).toBeCloseTo(1.5, 2);
    expect(estimateVideoSize({ width: 1920, height: 1080 }, FPS, 'standard', 60)).toBeCloseTo(61.4e6, -5);
  });
});
