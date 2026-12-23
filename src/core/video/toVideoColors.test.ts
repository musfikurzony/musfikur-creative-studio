import { expect, it } from 'vitest';
import { toVideoColors } from './toVideoColors';

const convert = (...pixels: [number, number, number][]) => {
  const target = new Uint8Array(6);
  toVideoColors(Uint8ClampedArray.from(pixels.flatMap((pixel) => [...pixel, 255])), 2, 2, target);
  return [...target];
};
const four = (color: [number, number, number]) => convert(color, color, color, color);

it.each([
  ['black', [0, 0, 0], [16, 128, 128]],
  ['white', [255, 255, 255], [235, 128, 128]],
  ['grey', [128, 128, 128], [126, 128, 128]],
  ['red', [255, 0, 0], [63, 102, 240]],
  ['green', [0, 255, 0], [173, 42, 26]],
  ['blue', [0, 0, 255], [32, 240, 118]],
] as [string, [number, number, number], number[]][])('gives %s its standard values', (_, color, [y, u, v]) => {
  expect(four(color)).toEqual([y, y, y, y, u, v]);
});
it('keeps the brightness of each pixel and mixes their colors', () => {
  expect(convert([255, 255, 255], [0, 0, 0], [0, 0, 0], [255, 255, 255])).toEqual([235, 16, 16, 235, 128, 128]);
  expect(convert([255, 0, 0], [255, 0, 0], [0, 0, 255], [0, 0, 255]).slice(4)).toEqual([171, 179]);
});
it('puts rows and color planes in their places', () => {
  const target = new Uint8Array(24);
  const rgba = new Uint8ClampedArray(64);
  // The last two by two pixels are red.
  for (const pixel of [10, 11, 14, 15]) rgba[pixel * 4] = 255;
  toVideoColors(rgba, 4, 4, target);
  expect([...target].map((value, i) => (value === 16 || value === 128 ? -1 : i)).filter((i) => i >= 0)).toEqual([10, 11, 14, 15, 19, 23]);
});
