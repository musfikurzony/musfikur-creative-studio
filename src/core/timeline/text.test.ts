import { expect, it } from 'vitest';
import { parseCube, fromBase64 } from '../color/cube';
import { filterChange, isPlainLook, PLAIN_LOOK } from '../color/look';
import { addAssets } from '../project/assets';
import { createProject } from '../project/createProject';
import { parseProject } from '../project/migrations';
import { defaultSettings } from '../project/presets';
import type { Project } from '../project/schema';
import { formatSubtitles, parseSubtitles } from '../text/subtitles';
import { wrapText } from '../text/text';
import { micros } from '../time/micros';
import { sampleItem } from '@/test/mediaSamples';
import * as edit from './edit';
import { placementAt, valueAt } from './keys';
import { isValidLane } from './lane';
import { TRANSITION_IDS, transitionMotion } from './motion';
import { layersAt } from './picture';
import type { Clip } from './timeline';

const S = 1_000_000;
const empty = createProject('Demo', defaultSettings());
const base = addAssets(empty, [sampleItem('film', { kind: 'video', mimeType: 'video/mp4', duration: micros(10 * S) })]);
const film = edit.appendPicture(base, 'film').project;
const id = (film.clips[0] as Clip).id;
const lane = (project: Project) => edit.trackLane(project, (film.clips[0] as Clip).trackId);
const at = (project: Project, seconds: number) => layersAt(project, seconds * S);

it('moves a picture between keyframes', () => {
  let project = edit.toggleKey(film, id, 'x', 2 * S).project;
  project = edit.setPicture(project, id, () => ({ x: 1, scale: 2 }), 4 * S).project;
  const x = (seconds: number) => at(project, seconds)[0]?.picture.x;
  expect([x(0), x(2), x(3), x(4), x(9)]).toEqual([0, 0, 0.5, 1, 1]);
  // Only what has keyframes changes over time.
  expect(at(project, 0)[0]?.picture.scale).toBe(2);
  const linear = edit.setEasing(project, id, 2 * S, 'linear').project;
  const hold = edit.setEasing(project, id, 2 * S, 'hold').project;
  expect([at(linear, 2.5)[0]?.picture.x, at(hold, 3.9)[0]?.picture.x]).toEqual([0.25, 0]);
  // Taking the last one away keeps what is seen at that moment.
  const one = edit.toggleKey(project, id, 'x', 2 * S).project;
  const none = edit.toggleKey(one, id, 'x', 4 * S).project;
  expect([lane(none)[0]?.keys, lane(none)[0]?.picture.x]).toEqual([[], 1]);
});

it('keeps movement in place when a clip is cut, trimmed, joined or played faster', () => {
  const moving = edit.setPicture(edit.toggleKey(film, id, 'x', 0).project, id, () => ({ x: 1 }), 8 * S).project;
  const seen = (project: Project, seconds: number) => Math.round((at(project, seconds)[0]?.picture.x ?? NaN) * 1e4) / 1e4;
  const cut = edit.split(moving, { clipId: id }, 3 * S).project;
  const trimmed = edit.trimClip(moving, id, 'start', 2 * S).project;
  for (const seconds of [3, 4.5, 7, 9]) expect([seen(cut, seconds), seen(trimmed, seconds)]).toEqual([seen(moving, seconds), seen(moving, seconds)]);
  expect(lane(edit.join(cut, { clipId: id }).project)).toEqual(lane(moving));
  expect(seen(edit.setSpeed(moving, id, 2).project, 2)).toBe(seen(moving, 4));
});

it('plays the chosen transition where clips overlap', () => {
  const halves = edit.split(film, undefined, 5 * S).project;
  const second = lane(halves)[1] as Clip;
  const wiped = edit.setTransition(halves, second.id, 'wipe-left').project;
  expect(isValidLane(lane(wiped))).toBe(true);
  // One second of overlap, from 4 to 5 seconds.
  expect(at(wiped, 4.25).map(({ motion, isTransition }) => [isTransition, motion.opacity, motion.reveal])).toEqual([
    [true, 1, undefined],
    [true, 1, { left: 0.75, top: 0, right: 0, bottom: 0 }],
  ]);
  expect(() => edit.setTransition(film, id, 'zoom')).toThrow('right before');
});

it('starts every transition with the old picture and ends it with the new one', () => {
  for (const type of TRANSITION_IDS) {
    const end = transitionMotion(type, 1, 'to');
    expect([end.opacity, end.x + 0, end.y + 0, end.scale]).toEqual([1, 0, 0, 1]);
    expect(end.reveal === undefined || JSON.stringify(end.reveal) === '{"circle":1}' || Object.values(end.reveal).every((side) => side === 0)).toBe(true);
    expect(transitionMotion(type, 0, 'from')).toMatchObject({ opacity: 1, scale: 1 });
    const { opacity, x, y, reveal } = transitionMotion(type, 0, 'to');
    const isHidden = opacity === 0 || Math.abs(x) === 1 || Math.abs(y) === 1 || (reveal && Object.values(reveal).includes('circle' in reveal ? 0 : 1));
    expect(isHidden).toBe(true);
  }
});

it('puts text in front, and lets it appear and disappear', () => {
  const { project } = edit.addText(film, 'title', micros(2 * S));
  expect(at(project, 4).map(({ clip }) => clip.text?.content)).toEqual([undefined, 'Title']);
  const opacity = (seconds: number) => at(project, seconds)[1]?.motion.opacity;
  expect([opacity(2), opacity(2.25), opacity(3), opacity(6.75)]).toEqual([0, 0.5, 1, 0.5]);
  const typed = edit.addText(empty, 'typed', micros(0)).project;
  expect(at(typed, 0.5)[0]?.written).toBe(0.25);
  // A second one at the same time gets a track of its own.
  expect(edit.addText(project, 'title', micros(3 * S)).project.tracks).toHaveLength(3);
  expect(edit.addText(film, 'watermark', micros(3 * S)).project.clips[1]).toMatchObject({ start: 0, duration: 10 * S });
  expect(parseProject(JSON.parse(JSON.stringify(project)))).toEqual(project);
});

it('reads and writes subtitles', () => {
  const srt = '\uFEFF1\r\n00:00:01,500 --> 00:00:03,000\r\n<i>Hello</i> &amp; welcome\r\nsecond line\r\n\r\n2\r\n01:00:02,000 --> 01:00:04,250\r\nBye\r\n';
  const cues = parseSubtitles(srt);
  expect(cues).toEqual([{ start: 1.5 * S, end: 3 * S, text: 'Hello & welcome\nsecond line' }, { start: 3602 * S, end: 3604.25 * S, text: 'Bye' }]);
  expect(parseSubtitles(formatSubtitles(cues))).toEqual(cues);
  expect(parseSubtitles('WEBVTT\n\n00:01.000 --> 00:02.000 align:start\nHi')).toEqual([{ start: S, end: 2 * S, text: 'Hi' }]);
  expect(() => parseSubtitles('Just a letter')).toThrow('No subtitles');
  const { project } = edit.addSubtitles(empty, [{ start: 0, end: 3 * S, text: 'One' }, { start: 2 * S, end: 4 * S, text: 'Two' }]);
  expect(project.tracks[0]?.name).toBe('Subtitles');
  expect(edit.cuesOf(project, project.tracks[0]?.id ?? '')).toEqual([{ start: 0, end: 2 * S, text: 'One' }, { start: 2 * S, end: 4 * S, text: 'Two' }]);
});

it('breaks long lines', () => {
  const measure = (text: string) => text.length;
  expect(wrapText('one two three\nfour', 7, measure)).toEqual(['one two', 'three', 'four']);
  expect(wrapText('abcdefghij kl', 4, measure)).toEqual(['abcd', 'efgh', 'ij', 'kl']);
  expect(wrapText('', 4, measure)).toEqual(['']);
});

it('reads color files and shares them between clips and projects', () => {
  const rows = (size: number, change: (value: number) => number) =>
    Array.from({ length: size ** 3 }, (_, i) => [i % size, Math.floor(i / size) % size, Math.floor(i / size ** 2)].map((v) => change(v / (size - 1)).toFixed(6)).join(' ')).join('\n');
  const invert = `# made for a test\nTITLE "Negative"\nLUT_3D_SIZE 2\n${rows(2, (v) => 1 - v)}`;
  const table = parseCube(invert);
  expect(table).toMatchObject({ title: 'Negative', size: 2 });
  expect([...table.colors.slice(0, 6)]).toEqual([255, 255, 255, 0, 255, 255]);
  // A larger table is made smaller and still gives the same colors.
  const large = parseCube(`LUT_3D_SIZE 65\n${rows(65, (v) => v)}`);
  expect(large.size).toBe(33);
  expect([...large.colors.slice(-3), ...large.colors.slice(48, 51)]).toEqual([255, 255, 255, 128, 0, 0]);
  expect(() => parseCube('LUT_3D_SIZE 2\n0 0 0')).toThrow('not complete');
  expect(() => parseCube('hello')).toThrow('.cube');

  const { project } = edit.addLut(film, id, 'Negative', table);
  expect(edit.addLut(project, id, 'Again', table).project.luts).toHaveLength(1);
  expect(fromBase64(project.luts[0]?.data ?? '')).toEqual(table.colors);
  expect(edit.paste(empty, edit.copy(project, { clipId: id }), 0).project.luts).toEqual(project.luts);
});

it('knows when a look changes nothing', () => {
  expect([isPlainLook({ ...PLAIN_LOOK }), isPlainLook({ ...PLAIN_LOOK, blur: 0.1 })]).toEqual([true, false]);
  expect(isPlainLook({ ...PLAIN_LOOK, ...filterChange({ saturation: -1 }), ...filterChange({}) })).toBe(true);
});

it('finds values between keyframes, also outside of them', () => {
  const keys = [{ property: 'gain', time: micros(-S), value: 0, easing: 'linear' }, { property: 'gain', time: micros(S), value: 10, easing: 'linear' }] as const;
  expect([-2, 0, 2].map((time) => valueAt(keys, 'gain', time * S))).toEqual([0, 5, 10]);
  const clip = lane(film)[0] as Clip;
  expect(placementAt({ ...clip, keys }, 0)).toBe(clip.picture);
});
