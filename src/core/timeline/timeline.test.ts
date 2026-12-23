import { describe, expect, it } from 'vitest';
import { sampleItem } from '@/test/mediaSamples';
import { addAssets } from '../project/assets';
import { createProject } from '../project/createProject';
import { parseProject } from '../project/migrations';
import { defaultSettings } from '../project/presets';
import { formatTimecode } from '../time/format';
import { micros } from '../time/micros';
import { rulerTicks } from './ruler';
import { appendAudioClip, removeClip, timelineDuration } from './timeline';

const project = addAssets(createProject('Demo', defaultSettings()), [
  sampleItem('a', { duration: micros(2_000_000) }),
  sampleItem('b', { duration: micros(500_001) }),
  sampleItem('silent', { duration: micros(0) }),
  sampleItem('photo', { kind: 'image', duration: null }),
]);

describe('timeline', () => {
  it('places sounds one after another on one track', () => {
    const next = appendAudioClip(appendAudioClip(project, 'a'), 'b');
    expect(next.tracks).toHaveLength(1);
    expect(next.clips.map(({ start, duration }) => [start, duration])).toEqual([
      [0, 2_000_000],
      [2_000_000, 500_001],
    ]);
    expect(timelineDuration(next)).toBe(2_500_001);
    expect(parseProject(next)).toEqual(next);
    expect(project.clips).toEqual([]);
  });

  it('removes only the chosen clip and leaves the others where they are', () => {
    const next = appendAudioClip(appendAudioClip(project, 'a'), 'b');
    const kept = removeClip(next, next.clips[0]?.id ?? '');
    expect(kept.clips.map((clip) => clip.start)).toEqual([2_000_000]);
  });

  it.each(['silent', 'photo', 'unknown'])('refuses %s', (id) => {
    expect(() => appendAudioClip(project, id)).toThrow();
  });
});

describe('ruler', () => {
  it.each([0.5, 3, 40, 100, 400])('keeps labels readable and unique at %d pixels per second', (zoom) => {
    const { step, ticks } = rulerTicks(3590, 3590 + 1500 / zoom, zoom);
    expect(step * zoom).toBeGreaterThanOrEqual(84);
    expect(new Set(ticks.map((tick) => tick.label)).size).toBe(ticks.length);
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
