import { expect, it } from 'vitest';
import { contains, cropSide, geometryOf, normalAngle, PLAIN_PICTURE } from './placement';

const canvas = { width: 1920, height: 1080 };
const tall = { width: 100, height: 200 };
const box = (change: Partial<typeof PLAIN_PICTURE>, picture = tall) => {
  const { centerX, centerY, width, height, rotation } = geometryOf(canvas, picture, { ...PLAIN_PICTURE, ...change });
  return [centerX, centerY, width, height, rotation].map((value) => Math.round(value));
};

it('fits or fills the canvas in the picture’s own shape', () => {
  expect(box({})).toEqual([960, 540, 540, 1080, 0]);
  expect(box({ fit: 'cover' })).toEqual([960, 540, 1920, 3840, 0]);
  expect(box({ scale: 0.5, x: -0.25, y: 0.25 })).toEqual([480, 810, 270, 540, 0]);
});

it('fits a picture on its side as it is seen', () => {
  // Now 2:1 as seen, so the width limits it.
  expect(box({ turns: 1 })).toEqual([960, 540, 960, 1920, 90]);
  expect(box({ turns: 3, angle: 10 })).toEqual([960, 540, 960, 1920, 280]);
});

it('uses only the cropped part, and fits that', () => {
  const crop = { left: 0, top: 0.25, right: 0, bottom: 0.25 };
  expect(box({ crop })).toEqual([960, 540, 1080, 1080, 0]);
  expect(geometryOf(canvas, tall, { ...PLAIN_PICTURE, crop }).source).toEqual({ x: 0, y: 50, width: 100, height: 100 });
  expect(cropSide(crop, 'top', 2).top).toBeCloseTo(0.7);
  expect(cropSide(crop, 'left', -1).left).toBe(0);
});

it('knows what lies under a point, also when turned', () => {
  const upright = geometryOf(canvas, tall, PLAIN_PICTURE);
  const turned = geometryOf(canvas, tall, { ...PLAIN_PICTURE, angle: 90 });
  expect([contains(upright, 960, 100), contains(upright, 500, 540)]).toEqual([true, false]);
  expect([contains(turned, 960, 100), contains(turned, 500, 540)]).toEqual([false, true]);
});

it('keeps angles between -180 and 180', () => expect([190, -190, 360, 45].map(normalAngle)).toEqual([-170, 170, 0, 45]));
