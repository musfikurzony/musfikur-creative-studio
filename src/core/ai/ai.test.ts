import { describe, expect, it } from 'vitest';
import { SoundAnalyzer } from '../audio/analysis';
import { createProject } from '../project/createProject';
import { defaultSettings } from '../project/presets';
import type { Project } from '../project/schema';
import { trackLane } from '../timeline/edit';
import { PLAIN_CLIP, type Clip } from '../timeline/timeline';
import { addTrack } from '../timeline/tracks';
import { micros } from '../time/micros';
import { autoLook } from './autoLook';
import { fitToBeats } from './beats';
import { CAPTION_STYLES, groupWords } from './captions';
import { showCutout } from './cutout';
import { reframe } from './follow';
import { withoutScraps } from './matte';
import { findPauses, removeTime, suggestLimit, wholeFrames } from './pauses';
import { difference, findCuts, splitAtScenes } from './scenes';

const RATE = { num: 30, den: 1 };
const s = (seconds: number) => micros(Math.round(seconds * 1e6));

function projectWith(kind: 'audio' | 'video', ...clips: Partial<Clip>[]): { project: Project; trackId: string } {
  const { project, track } = addTrack(createProject('Test', defaultSettings()), kind);
  const placed = clips.map((clip, i): Clip => ({ ...PLAIN_CLIP, id: `c${i}`, trackId: track.id, assetId: 'a', start: s(0), duration: s(1), ...clip }));
  const asset = { id: 'a', kind: 'video' as const, name: 'a', mimeType: 'video/mp4', sizeBytes: 1, duration: s(100) };
  return { project: { ...project, clips: placed, assets: [asset, { ...asset, id: 'b' }] }, trackId: track.id };
}

describe('subtitles from words', () => {
  const say = (text: string, start = 0, each = 0.4) => text.split(' ').map((word, i) => ({ text: ` ${word}`, start: start + i * each, end: start + i * each + 0.35 }));

  it('ends subtitles with sentences and pauses', () => {
    const cues = groupWords([...say('Hello and welcome to this film.'), ...say('Today we cook', 2.5), ...say('some rice', 6)], CAPTION_STYLES.full);
    expect(cues.map(({ text }) => text)).toEqual(['Hello and welcome to this film.', 'Today we cook', 'some rice']);
    expect(cues[0]).toMatchObject({ start: 0, end: 2_500_000 });
    expect(cues[1]?.start).toBe(2_500_000);
  });
  it.each(['full', 'short'] as const)('keeps the %s style within its size, in order, and loses no word', (style) => {
    const text = Array.from({ length: 200 }, (_, i) => `word${i}${i % 9 === 8 ? ',' : ''}`).join(' ');
    const cues = groupWords(say(text, 0, 0.25), CAPTION_STYLES[style]);
    const { line, lines } = CAPTION_STYLES[style];
    for (const [i, cue] of cues.entries()) {
      expect(cue.text.split('\n').length).toBeLessThanOrEqual(lines);
      expect(cue.text.length).toBeLessThanOrEqual(line * lines);
      expect(cue.end).toBeGreaterThan(cue.start);
      expect(cue.end).toBeLessThanOrEqual(cues[i + 1]?.start ?? Infinity);
    }
    expect(cues.map((cue) => cue.text.replaceAll('\n', ' ')).join(' ')).toBe(text);
  });
  it('does not count a pause as part of a long word', () => {
    expect(groupWords([{ text: ' Well', start: 1, end: 5 }], CAPTION_STYLES.full)[0]?.end).toBe(2_200_000);
  });
});

describe('pauses', () => {
  const levels = Float32Array.from({ length: 200 }, (_, i) => (i >= 40 && i < 80 ? -20 : i >= 120 && i < 125 ? -60 : i >= 90 && i < 160 ? -18 : -62));

  it('finds them, keeps some air, and leaves short ones', () => {
    const below = suggestLimit(levels);
    expect(below).toBeGreaterThan(-60);
    expect(below).toBeLessThan(-22);
    const found = findPauses(levels, 0.05, { below, shortest: 0.4, keep: 0.1 });
    expect(found.map(({ start, end }) => [start.toFixed(2), end.toFixed(2)])).toEqual([['0.00', '1.90'], ['4.10', '4.40'], ['8.10', '10.00']]);
    expect(wholeFrames([{ start: 1.01, end: 1.99 }, { start: 3.001, end: 3.02 }], RATE)).toEqual([{ start: 1_033_333, end: 1_966_667 }]);
  });
  it('cuts every track at the same place and keeps texts whole', () => {
    const { project: base, trackId } = projectWith('video', { duration: s(10) });
    const { project, track } = addTrack(base, 'text');
    const title: Clip = { ...PLAIN_CLIP, id: 't', trackId: track.id, assetId: null, still: true, start: s(1), duration: s(8) };
    const after = removeTime({ ...project, clips: [...project.clips, title] }, [{ start: s(2), end: s(3) }, { start: s(5), end: s(7) }]).project;
    expect(trackLane(after, trackId).map((clip) => [clip.start, clip.duration, clip.sourceStart])).toEqual([[0, s(2), 0], [s(2), s(2), s(3)], [s(4), s(3), s(7)]]);
    expect(trackLane(after, track.id).map((clip) => [clip.start, clip.duration])).toEqual([[s(1), s(5)]]);
    expect(trackLane(removeTime(project, [{ start: s(2), end: s(3) }], track.id).project, trackId)).toHaveLength(1);
  });
});

describe('beats', () => {
  it.each([[90, 0.3], [128, 0]])('finds the beats of music at %i beats a minute', (tempo, offset) => {
    const rate = 44_100;
    const total = rate * 20;
    const sound = new Float32Array(total);
    const period = (60 / tempo) * rate;
    for (let beat = offset * rate; beat < total; beat += period) {
      for (let i = 0; i < 4000 && beat + i < total; i++) sound[Math.floor(beat) + i] = 0.8 * Math.exp(-i / 900) * Math.sin(i * 0.02);
    }
    const analyzer = new SoundAnalyzer(rate, total);
    for (let at = 0; at < total; at += 4096) analyzer.add(sound.subarray(at, at + 4096), sound.subarray(at, at + 4096));
    const { beats, tempo: found } = analyzer.finish();
    expect(Math.abs((found ?? 0) - tempo)).toBeLessThanOrEqual(2);
    const errors = beats.map((beat) => Math.abs((((beat - offset) / (60 / tempo) + 0.5) % 1) - 0.5) * (60 / tempo));
    expect(beats.length).toBeGreaterThan((20 * tempo) / 60 - 4);
    expect(errors.filter((error) => error > 0.025).length).toBeLessThanOrEqual(1);
  });
  it('ends each clip on a beat, without gaps', () => {
    const beats = Array.from({ length: 40 }, (_, i) => i * 0.5e6);
    const { project, trackId } = projectWith('video', { still: true, duration: s(5) }, { start: s(5), duration: s(1.7) }, { start: s(7), duration: s(0.3) }, { start: s(8), still: true, duration: s(2) });
    const { project: after, changed } = fitToBeats(project, trackId, beats, 4, RATE);
    expect(changed).toBe(3);
    // Images get four beats. The videos have less, so one gets three and the other stays.
    expect(trackLane(after, trackId).map((clip) => [clip.start, clip.duration])).toEqual([[0, s(2)], [s(2), s(1.5)], [s(3.5), s(0.3)], [s(3.8), s(1.7)]]);
  });
});

describe('scenes', () => {
  const picture = (r: number, g: number, b: number) => new Uint8ClampedArray(400).map((_, i) => [r, g, b, 255][i % 4] as number);
  it('tells a new scene from movement and flicker', () => {
    expect(difference(picture(200, 30, 30), picture(200, 30, 30))).toBe(0);
    expect(difference(picture(200, 30, 30), picture(30, 60, 200))).toBeGreaterThan(0.4);
    expect(findCuts([0.02, 0.03, 0.6, 0.02, 0.01], 'normal')).toEqual([2]);
    expect(findCuts([0.3, 0.28, 0.31, 0.3, 0.29], 'normal')).toEqual([]);
  });
  it('splits where the scenes are seen, also when faster or reversed', () => {
    const { project, trackId } = projectWith('video', { start: s(1), duration: s(4), sourceStart: s(2), speed: 2, reversed: true });
    const { project: after, pieces } = splitAtScenes(project, 'c0', [s(4), s(8), s(50)]);
    expect(pieces).toBe(3);
    expect(trackLane(after, trackId).map(({ start }) => start)).toEqual([s(1), s(2), s(4)]);
    expect(() => splitAtScenes(project, 'c0', [])).toThrow('No change of scene');
  });
});

describe('light and colors', () => {
  const scene = (r: number, g: number, b: number) => new Uint8ClampedArray(4000).map((_, i) => ([r, g, b, 1][i % 4] as number) * (0.3 + ((i >> 2) / 1000) * 0.9));
  it('makes dark pictures lighter and warm light neutral, and leaves good ones nearly alone', () => {
    expect(autoLook(scene(60, 60, 60)).exposure).toBeGreaterThan(0.4);
    expect(autoLook(scene(200, 200, 200)).exposure).toBeLessThan(0.05);
    expect(autoLook(scene(150, 130, 105)).temperature).toBeLessThan(-0.1);
    expect(autoLook(scene(105, 130, 150)).temperature).toBeGreaterThan(0.1);
    expect(autoLook(scene(150, 150, 150)).temperature).toBeCloseTo(0);
    expect(autoLook(new Uint8ClampedArray(400).fill(90))).toEqual({});
  });
});

describe('reframing', () => {
  const tall = (clip: Partial<Clip> = {}) => {
    const { project } = projectWith('video', { duration: s(10), ...clip });
    return { ...project, settings: { ...project.settings, canvas: { width: 1080, height: 1920 } } };
  };
  const wide = { width: 1920, height: 1080 };
  const at = (seconds: number, x: number) => ({ time: seconds * 1e6, x, y: 0.5 });

  it('keeps someone who stands still in the middle, without keyframes', () => {
    const clip = reframe(tall(), 'c0', wide, [at(1, 0.7), at(2, 0.71), at(3, 0.7)]).project.clips[0];
    expect(clip?.picture.fit).toBe('cover');
    expect(clip?.keys).toEqual([]);
    // The picture is 3.16 times as wide as the canvas.
    expect(clip?.picture.x).toBeCloseTo(-0.632, 2);
  });
  it('follows someone who walks, and never shows the edge', () => {
    const walk = Array.from({ length: 30 }, (_, i) => at(i / 3, i / 29));
    const keys = reframe(tall(), 'c0', wide, walk).project.clips[0]?.keys ?? [];
    expect(keys.length).toBeGreaterThan(4);
    expect(keys[0]?.value).toBeCloseTo(1.08, 1);
    expect(keys.at(-1)?.value).toBeLessThan(-0.7);
    for (const [i, { value, time }] of keys.entries()) {
      expect(Math.abs(value)).toBeLessThanOrEqual(1.081);
      expect(time).toBeGreaterThan(keys[i - 1]?.time ?? -1);
    }
  });
  it('explains when there is nothing to do', () => {
    expect(() => reframe(tall(), 'c0', { width: 1080, height: 1920 }, [at(1, 0.5)])).toThrow('already has the shape');
    expect(() => reframe(tall(), 'c0', wide, [])).toThrow('Nothing to follow');
  });
});

it('removes loose scraps from a cut-out, but not a second person', () => {
  const width = 20;
  const values = new Float32Array(400);
  const fill = (x: number, y: number, w: number, h: number) => {
    for (let row = y; row < y + h; row++) values.fill(0.9, row * width + x, row * width + x + w);
  };
  fill(2, 4, 6, 16);
  fill(12, 8, 5, 12);
  fill(18, 1, 2, 2);
  const cleaned = withoutScraps(values, width);
  expect([cleaned[5 * width + 3], cleaned[10 * width + 13], cleaned[width + 18]].map((v) => (v ?? 0) > 0)).toEqual([true, true, false]);
});

it('shows a cut-out in place of the video and keeps its sound', () => {
  const { project, trackId } = projectWith('video', { sourceStart: s(5), duration: s(2), speed: 2 });
  const { clips, tracks } = showCutout(project, 'c0', 'b').project;
  expect(clips.find((clip) => clip.trackId === trackId)).toMatchObject({ id: 'c0', assetId: 'b', sourceStart: 0, muted: true, speed: 2 });
  const sound = clips.find((clip) => clip.id !== 'c0');
  expect(sound).toMatchObject({ assetId: 'a', sourceStart: s(5), muted: false, start: 0 });
  expect(tracks.find((track) => track.id === sound?.trackId)?.kind).toBe('audio');
});
