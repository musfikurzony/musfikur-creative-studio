import { describe, expect, it } from 'vitest';
import { formatTimecode } from '../time/format';
import { micros } from '../time/micros';
import { gridStep, rulerTicks } from './ruler';

describe('ruler', () => {
  it.each([0.5, 3, 40, 100, 400])('keeps labels readable and unique at %d pixels per second', (zoom) => {
    const { step, ticks } = rulerTicks(3590, 3590 + 1500 / zoom, zoom);
    expect(step * zoom).toBeGreaterThanOrEqual(84);
    expect(new Set(ticks.map((tick) => tick.label)).size).toBe(ticks.length);
  });
  it.each([0.5, 3, 40, 100, 400])('has a grid that lines up with the labels at %d pixels per second', (zoom) => {
    const parts = rulerTicks(0, 1, zoom).step / gridStep(zoom);
    expect(parts).toBeCloseTo(Math.round(parts));
    expect(gridStep(zoom) * zoom).toBeGreaterThanOrEqual(18);
  });
  it('labels fractions exactly', () => {
    expect(rulerTicks(0, 0.35, 900).ticks.map((tick) => tick.label)).toEqual(['0:00.0', '0:00.1', '0:00.2', '0:00.3']);
  });
});

it.each([
  [0, '0:00.000'],
  [1_999_999, '0:01.999'],
  [3_661_005_000, '1:01:01.005'],
])('formats %d as %s', (time, expected) => expect(formatTimecode(micros(time))).toBe(expected));
