import { describe, expect, it } from 'vitest';
import { sampleItem } from '@/test/mediaSamples';
import { createProject } from '../project/createProject';
import { defaultSettings } from '../project/presets';
import { parseProject } from '../project/migrations';
import { addAssets, removeAsset, replaceAsset } from '../project/assets';
import type { Project } from '../project/schema';
import { micros } from '../time/micros';
import { appendAudioClip, copy, join, paste, split, trimClip } from '../timeline/edit';
import { timelineDuration, type Clip } from '../timeline/timeline';
import { tracksOf } from '../timeline/tracks';
import { addLogo, addVisual, fitToProject, restyleVisual, setBackground, setVisual } from './edit';
import { formatLyrics, lineAt, parseLyrics } from './lyrics';
import { VISUAL_PRESETS, type VisualPreset } from './presets';
import { paramOf, templateOf, TEMPLATES } from './registry';
import { PLAIN_VISUAL, visualSchema } from './settings';
import { SoundEye, type ReadSamples } from './sound';
import { scatter } from './template';

const RATE = 48_000;
const from = (sample: (seconds: number) => number): ReadSamples => (start, target) => {
  for (let i = 0; i < target.length; i++) target[i] = start + i < 0 ? 0 : sample((start + i) / RATE);
};
const tone = (hz: number, level = 0.5) => from((t) => level * Math.sin(2 * Math.PI * hz * t));
const eye = (read: ReadSamples, change = {}) => new SoundEye(read, RATE, 30, { ...PLAIN_VISUAL, ...change });
const loudest = (values: Float32Array) => values.indexOf(Math.max(...values));

describe('hearing', () => {
  it.each([60, 250, 1000, 4000, 12_000])('shows a tone of %i Hz in the right place', (hz) => {
    const bands = eye(tone(hz)).at(60).bands(32);
    const place = (Math.log(hz / PLAIN_VISUAL.low) / Math.log(PLAIN_VISUAL.high / PLAIN_VISUAL.low)) * 32;
    expect(Math.abs(loudest(bands) + 0.5 - place)).toBeLessThanOrEqual(1.5);
    expect(Math.max(...bands)).toBeGreaterThan(0.6);
  });
  it('tells low, middle and high sounds apart', () => {
    const [low, middle, high] = [80, 700, 7000].map((hz) => eye(tone(hz)).at(60)) as [ReturnType<SoundEye['at']>, ReturnType<SoundEye['at']>, ReturnType<SoundEye['at']>];
    expect(low.bass).toBeGreaterThan(Math.max(low.mid, low.treble) + 0.1);
    expect(middle.mid).toBeGreaterThan(Math.max(middle.bass, middle.treble) + 0.1);
    expect(high.treble).toBeGreaterThan(Math.max(high.bass, high.mid) + 0.1);
  });
  it('shows nothing for silence', () => {
    const sound = eye(from(() => 0)).at(60);
    expect(Math.max(...sound.bands(20), sound.bass, sound.kick, sound.level, sound.peak(3, 20), ...sound.wave(20, 0.02))).toBe(0);
  });
  it('follows the sensitivity settings', () => {
    const quiet = (change: object) => Math.max(...eye(tone(80, 0.05), change).at(60).bands(32));
    expect(quiet({ bass: 0 })).toBeLessThan(0.05);
    expect(quiet({ bass: 1.5 })).toBeGreaterThan(quiet({}) * 1.3);
    expect(quiet({ treble: 0 })).toBeCloseTo(quiet({}), 5);
  });
  it('falls slowly with more smoothing, but rises at once', () => {
    const burst = from((t) => (t < 1 ? 0.5 * Math.sin(2 * Math.PI * 1000 * t) : 0));
    const after = (smoothing: number, frame: number) => Math.max(...eye(burst, { smoothing }).at(frame).bands(16));
    expect(after(0, 45)).toBe(0);
    expect(after(1, 45)).toBeGreaterThan(0.3);
    expect(after(1, 1)).toBeGreaterThan(0.6);
  });
  it('notices a drum when it begins and not afterwards', () => {
    const drum = eye(from((t) => (t >= 1 && t < 3 ? 0.6 * Math.sin(2 * Math.PI * 80 * t) : 0)), { fftSize: 1024 });
    expect(drum.at(28).kick).toBe(0);
    expect(drum.at(32).kick).toBeGreaterThan(0.7);
    expect(drum.at(80).kick).toBeLessThan(0.1);
  });
  it('keeps the curve of a steady tone still', () => {
    const sound = eye(tone(440));
    const [first, second] = [sound.at(31).wave(100, 0.02), sound.at(44).wave(100, 0.02)];
    first.forEach((value, i) => expect(Math.abs(value - (second[i] as number))).toBeLessThan(0.04));
  });
  it('gives the same answer whatever was asked before', () => {
    const song = from((t) => 0.4 * Math.sin(2 * Math.PI * (100 + 900 * (t % 1)) * t));
    const played = eye(song);
    for (let frame = 0; frame < 90; frame++) played.at(frame).bands(24);
    const jumped = eye(song);
    jumped.set({ ...PLAIN_VISUAL, bass: 3 });
    jumped.at(90).bands(24);
    jumped.set(PLAIN_VISUAL);
    expect(jumped.at(90).bands(24)).toEqual(played.at(90).bands(24));
    expect(jumped.at(90).kick).toBe(played.at(90).kick);
  });
});

describe('designs', () => {
  it('has one module for each, with settings that make sense', () => {
    expect(new Set(TEMPLATES.map(({ id }) => id)).size).toBe(13);
    for (const { params } of TEMPLATES) for (const { min, max, initial } of params) expect(initial >= min && initial <= max).toBe(true);
  });
  it.each(VISUAL_PRESETS)('$name is valid', ({ settings }) => {
    expect(visualSchema.safeParse({ ...PLAIN_VISUAL, ...settings }).success).toBe(true);
    const known = templateOf(settings.template)?.params.map(({ key }) => key);
    for (const key of Object.keys(settings.params ?? {})) expect(known).toContain(key);
  });
  it('covers every design with a preset', () => {
    expect(new Set(VISUAL_PRESETS.map(({ settings }) => settings.template))).toEqual(new Set(TEMPLATES.map(({ id }) => id)));
  });
  it('keeps settings within their limits', () => {
    expect(paramOf({ template: 'bars', params: { count: 9999 } }, 'count')).toBe(160);
    expect(paramOf({ template: 'bars', params: {} }, 'count')).toBe(64);
    expect(paramOf({ template: 'unknown', params: {} }, 'count')).toBe(0);
  });
  it('scatters evenly and always in the same way', () => {
    const values = Array.from({ length: 2000 }, (_, i) => scatter(i >> 3, i & 7, 1));
    expect(values.reduce((a, b) => a + b) / 2000).toBeCloseTo(0.5, 1);
    expect(scatter(5, 6, 7)).toBe(scatter(5, 6, 7));
  });
});

describe('lyrics', () => {
  it('reads lines with times, in any order and repeated', () => {
    expect(parseLyrics('[ar:Band]\n[00:10.50][01:02.5]Chorus\r\n[00:01]Start\n[00:20.123]', 90e6)).toEqual([
      { time: 1_000_000, text: 'Start' },
      { time: 10_500_000, text: 'Chorus' },
      { time: 20_123_000, text: '' },
      { time: 62_500_000, text: 'Chorus' },
    ]);
  });
  it('spreads lines without a time', () => {
    expect(parseLyrics('One\n\nTwo', 10e6)).toEqual([{ time: 0, text: 'One' }, { time: 5e6, text: 'Two' }]);
    expect(parseLyrics('[00:02]One\nTwo\n[00:04]Three', 10e6).map(({ time }) => time)).toEqual([2e6, 3e6, 4e6]);
  });
  it('reads subtitles and clears long pauses', () => {
    const lines = parseLyrics('1\n00:00:01,000 --> 00:00:02,000\nHello\nthere\n\n2\n00:00:09,000 --> 00:00:10,000\nBye', 20e6);
    expect(lines).toEqual([{ time: 1e6, text: 'Hello there' }, { time: 2e6, text: '' }, { time: 9e6, text: 'Bye' }, { time: 10e6, text: '' }]);
  });
  it('writes what it can read again', () => {
    const lines = [{ time: 59_990_000, text: 'A' }, { time: 60_000_000, text: '' }, { time: 754_320_000, text: 'B' }];
    expect(formatLyrics(lines)).toBe('[00:59.99] A\n[01:00.00]\n[12:34.32] B');
    expect(parseLyrics(formatLyrics(lines), 1e9)).toEqual(lines);
  });
  it('finds the line being sung', () => {
    const lines = [{ time: 5, text: 'a' }, { time: 10, text: 'b' }];
    expect([0, 5, 9, 10, 99].map((time) => lineAt(lines, time))).toEqual([-1, 0, 0, 1, 1]);
  });
  it('refuses a file without words', () => expect(() => parseLyrics('[00:01]\n', 1e6)).toThrow('No lyrics'));
});

describe('on the timeline', () => {
  const preset = (id: string) => VISUAL_PRESETS.find((p) => p.id === id) as VisualPreset;
  const { project } = appendAudioClip(
    addAssets(createProject('Demo', defaultSettings()), [
      sampleItem('song', { duration: micros(20e6) }),
      sampleItem('photo', { kind: 'image', duration: null }),
      sampleItem('film', { kind: 'video', duration: micros(6e6) }),
    ]),
    'song',
  );
  const track = tracksOf(project, 'audio')[0] as Project['tracks'][number];
  const only = (p: Project, id: string | undefined) => p.clips.find((clip) => clip.id === id) as Clip;

  it('lasts as long as the song', () => {
    const { project: next, selectClip } = addVisual(project, preset('neon'));
    expect(only(next, selectClip)).toMatchObject({ start: 0, duration: 20e6, assetId: null, visual: { template: 'bars' } });
    expect(parseProject(JSON.parse(JSON.stringify(next)))).toEqual(next);
  });
  it('goes in front, but a moving background goes behind', () => {
    const first = addVisual(project, preset('neon'));
    const second = addVisual(first.project, preset('halo'));
    const third = addVisual(second.project, preset('aurora'));
    const order = tracksOf(third.project, 'video').map(({ id }) => third.project.clips.find((clip) => clip.trackId === id)?.visual?.template);
    expect(order).toEqual(['circle', 'bars', 'backdrop']);
  });
  it('keeps words and sound source when the design changes', () => {
    const { project: next, selectClip = '' } = addVisual(project, preset('neon'));
    const own = setVisual(next, selectClip, () => ({ source: track.id, imageId: 'photo', words: { content: 'Mine', font: 'montserrat' }, params: { count: 9 } })).project;
    expect(only(restyleVisual(own, selectClip, preset('halo')).project, selectClip).visual).toMatchObject({ template: 'circle', source: track.id, imageId: 'photo', words: { content: 'Mine' }, params: {} });
  });
  it('keeps lyrics in time through splitting, trimming and joining', () => {
    const { project: next, selectClip = '' } = addVisual(project, preset('lyrics'));
    const lines = [{ time: 2e6, text: 'a' }, { time: 12e6, text: 'b' }];
    const sung = setVisual(next, selectClip, () => ({ lines })).project;
    const { project: cut } = split(sung, { clipId: selectClip }, 10e6);
    const parts = cut.clips.filter((clip) => clip.visual).sort((a, b) => a.start - b.start);
    expect(parts.map((clip) => clip.visual?.lines.map(({ time }) => time))).toEqual([[2e6, 12e6], [-8e6, 2e6]]);
    const { project: joined } = join(cut, { clipId: (parts[0] as Clip).id });
    expect(joined.clips.filter((clip) => clip.visual)).toEqual([only(sung, selectClip)]);
    const { project: short } = trimClip(sung, selectClip, 'start', 5e6);
    expect(only(short, selectClip).visual?.lines[1]?.time).toBe(7e6);
    expect(only(fitToProject(short, selectClip).project, selectClip)).toMatchObject({ start: 0, duration: 20e6, visual: { lines } });
  });
  it('repeats a short background video silently behind everything', () => {
    const { project: scene } = addVisual(project, preset('neon'));
    const { project: next } = setBackground(scene, 'film');
    const back = next.clips.filter((clip) => clip.assetId === 'film');
    expect(back.map(({ start, duration, muted }) => [start, duration, muted])).toEqual([[0, 6e6, true], [6e6, 6e6, true], [12e6, 6e6, true], [18e6, 2e6, true]]);
    expect(tracksOf(next, 'video').at(-1)?.id).toBe(back[0]?.trackId);
    expect(timelineDuration(next)).toBe(20e6);
    expect(() => setBackground(scene, 'song')).toThrow('image or a video');
  });
  it('adds a logo in front', () => {
    const { project: scene } = addVisual(project, preset('neon'));
    const { project: next, selectClip } = addLogo(scene, 'photo');
    expect(tracksOf(next, 'video')[0]?.id).toBe(only(next, selectClip).trackId);
    expect(only(next, selectClip)).toMatchObject({ duration: 20e6, still: true });
  });
  it('looks after the image it shows', () => {
    const { project: scene, selectClip = '' } = addVisual(project, preset('record'));
    const shown = setVisual(scene, selectClip, () => ({ imageId: 'photo' })).project;
    expect(() => removeAsset(shown, 'photo')).toThrow('visualizer');
    expect(replaceAsset(shown, 'photo', sampleItem('new', { kind: 'image', duration: null })).clips.find((c) => c.visual)?.visual?.imageId).toBe('new');
    const other = paste({ ...project, assets: [], clips: [] }, copy(shown, { clipId: selectClip }), 0).project;
    expect(other.assets.map(({ id }) => id)).toEqual(['photo']);
  });
  it('opens a project from before visualizers', () => {
    const old = JSON.parse(JSON.stringify({ ...project, schemaVersion: 8 }));
    delete old.clips[0].visual;
    expect(parseProject(old)).toEqual(project);
  });
});
