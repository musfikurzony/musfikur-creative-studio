import { expect, it } from 'vitest';
import { clampZoom, END_SPACE, fitZoom, MAX_ZOOM, scrollForZoom } from './zoom';

it('fits a project in the visible width', () => {
  expect(fitZoom(100, 1000) * 100).toBeCloseTo(1000 - END_SPACE);
  expect(fitZoom(0.1, 1000)).toBe(MAX_ZOOM);
  expect(fitZoom(0, 1000)).toBe(40);
});

it('allows zooming out as far as fitting everything', () => {
  expect(clampZoom(0.001, 2)).toBe(2);
  expect(clampZoom(9999, 2)).toBe(MAX_ZOOM);
});

it('keeps the anchor in place', () => {
  const scroll = scrollForZoom(500, 200, 10, 30);
  expect((scroll + 200) / 30).toBeCloseTo((500 + 200) / 10);
});
