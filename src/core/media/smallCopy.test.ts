import { expect, it } from 'vitest';
import { sampleItem } from '@/test/mediaSamples';
import { needsSmallCopy, smallCopySize } from './smallCopy';

const video = (width: number, height: number, frameRate = 30) => sampleItem('v', { kind: 'video', width, height, frameRate, decodable: true });

it('is for videos that are hard to decode', () => {
  expect(needsSmallCopy(video(3840, 2160))).toBe(true);
  expect(needsSmallCopy(video(2160, 3840))).toBe(true);
  expect(needsSmallCopy(video(1920, 1080, 120))).toBe(true);
  expect(needsSmallCopy(video(1920, 1080, 60))).toBe(false);
  expect(needsSmallCopy(video(1280, 720))).toBe(false);
  expect(needsSmallCopy({ ...video(3840, 2160), decodable: false })).toBe(false);
  expect(needsSmallCopy({ ...video(3840, 2160), kind: 'image' })).toBe(false);
});

it('keeps the shape, with even sides', () => {
  expect(smallCopySize({ width: 3840, height: 2160 })).toEqual({ width: 1280, height: 720 });
  expect(smallCopySize({ width: 2160, height: 3840 })).toEqual({ width: 720, height: 1280 });
  expect(smallCopySize({ width: 4097, height: 1717 })).toEqual({ width: 1280, height: 536 });
});
