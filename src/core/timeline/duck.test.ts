import { expect, it } from 'vitest';
import { addAssets } from '../project/assets';
import { createProject } from '../project/createProject';
import { defaultSettings } from '../project/presets';
import type { Project } from '../project/schema';
import { micros } from '../time/micros';
import { sampleItem } from '@/test/mediaSamples';
import { duckTrack, findSpeech } from './duck';
import * as edit from './edit';
import { curveOf, valueAt } from './keys';
import { isValidLane } from './lane';
import { addTrack } from './tracks';
import { clipEnd, type Clip } from './timeline';

const S = 1_000_000;
const base = addAssets(createProject('Demo', defaultSettings()), [
  sampleItem('music', { kind: 'audio', duration: micros(8 * S) }),
  sampleItem('film', { kind: 'video', mimeType: 'video/mp4', duration: micros(20 * S) }),
]);
const music = edit.appendAudioClip(base, 'music').project;
const clip = music.clips[0] as Clip;
const heard = (project: Project, seconds: number) => {
  const found = project.clips.find((c) => c.trackId === clip.trackId && c.start <= seconds * S && clipEnd(c) > seconds * S) as Clip;
  return valueAt(found.keys, 'gain', seconds * S - found.start) ?? found.gain;
};

it('changes the volume over time, also after cutting', () => {
  let project = edit.toggleKey(music, clip.id, 'gain', 2 * S).project;
  project = edit.setGain(project, clip.id, -20, 4 * S).project;
  expect([0, 2, 3, 4, 7].map((t) => heard(project, t))).toEqual([0, 0, -10, -20, -20]);
  const cut = edit.split(project, { clipId: clip.id }, 3 * S).project;
  expect([2.5, 3.5, 5].map((t) => heard(cut, t))).toEqual([2.5, 3.5, 5].map((t) => heard(project, t)));
  expect([0, 4].map((t) => heard(edit.shiftGain(project, clip.id, 5).project, t))).toEqual([5, -15]);
  // Points cannot pass each other.
  const moved = edit.moveGainKey(project, clip.id, 2 * S, { time: 9 * S, value: 100 }).project;
  expect(moved.clips[0]?.keys.map(({ time, value }) => [time, value])).toEqual([[4 * S - 10_000, 36], [4 * S, -20]]);
  expect(edit.clearGainKeys(project, clip.id).project.clips).toEqual(music.clips);
  // Without points, the volume belongs to the whole clip.
  expect(edit.setGain(music, clip.id, -6, 4 * S).project.clips[0]).toMatchObject({ gain: -6, keys: [] });
});

it('reads curves the same way in any order', () => {
  const { keys } = edit.setGain(edit.toggleKey(music, clip.id, 'gain', 2 * S).project, clip.id, -20, 4 * S).project.clips[0] as Clip;
  const curve = curveOf(keys, 'gain');
  for (const t of [0, 1, 2.5, 3.9, 4, 6, 3, 0.5, 8]) expect(curve?.(t * S)).toBe(valueAt(keys, 'gain', t * S));
  expect(curveOf(keys, 'x')).toBeUndefined();
});

it('finds speech, but not noise in the background', () => {
  const levels = Float32Array.from({ length: 200 }, (_, i) => (i >= 40 && i < 80 ? -18 : i >= 84 && i < 100 ? -25 : i === 150 ? -20 : -46));
  // The short pause belongs to the speech, a single click does not.
  expect(findSpeech(levels, 0.05).map(({ start, end }) => [Math.round(start * 100) / 100, Math.round(end * 100) / 100])).toEqual([[2, 5]]);
  expect(findSpeech(new Float32Array(100).fill(-70), 0.05)).toEqual([]);
});

it('turns music down while someone speaks', () => {
  const louder = edit.setGain(music, clip.id, 3, 0).project;
  const ducked = duckTrack(louder, clip.trackId, [{ start: 2 * S, end: 3 * S }, { start: 3.5 * S, end: 4 * S }], 12).project;
  expect([1, 2, 3.2, 4, 5, 7].map((t) => heard(ducked, t))).toEqual([3, -9, -9, -9, 3, 3]);
  // Doing it again replaces what was there.
  const again = duckTrack(ducked, clip.trackId, [{ start: 6 * S, end: 7 * S }], 6).project;
  expect([2, 6.5].map((t) => heard(again, t))).toEqual([3, -3]);
  expect(() => duckTrack(music, clip.trackId, [{ start: 30 * S, end: 31 * S }], 12)).toThrow('Nobody speaks');
});

it('repeats music to the end of the pictures and fades it out', () => {
  expect(() => edit.fillToEnd(music, clip.id)).toThrow('pictures end before');
  const film = edit.appendPicture(music, 'film').project;
  const { project } = edit.fillToEnd(film, clip.id);
  const lane = edit.trackLane(project, clip.trackId);
  expect(isValidLane(lane)).toBe(true);
  expect(lane.map(({ start, duration, fadeOut }) => [start / S, duration / S, fadeOut / S])).toEqual([[0, 8, 0], [8, 8, 0], [16, 4, 2]]);
  // Music that is too long is shortened.
  const short = edit.trimClip(film, film.clips.find((c) => c.assetId === 'film')?.id ?? '', 'end', 5 * S).project;
  expect(edit.trackLane(edit.fillToEnd(short, clip.id).project, clip.trackId).map((c) => c.duration)).toEqual([5 * S]);
});

it('adds files at the playhead without covering anything up', () => {
  const at = (project: Project, id: string, seconds: number, soundOnly = false) => edit.placeAt(project, id, micros(seconds * S), undefined, { soundOnly, withSound: true }).project;
  const two = at(music, 'music', 3);
  expect(two.tracks).toHaveLength(2);
  expect(at(two, 'music', 12).tracks).toHaveLength(2);
  const film = at(at(music, 'film', 0), 'film', 5);
  const [front, back] = film.tracks.filter((track) => track.kind === 'video');
  expect([edit.trackLane(film, front?.id ?? '')[0]?.start, edit.trackLane(film, back?.id ?? '')[0]?.start]).toEqual([5 * S, 0]);
  // A free track behind another picture would hide it.
  const { project } = addTrack(edit.appendPicture(base, 'film').project, 'video');
  const [above] = project.tracks;
  expect(at(project, 'film', 2).clips.at(-1)?.trackId).toBe(above?.id);
  expect(at(base, 'film', 1, true).tracks[0]?.kind).toBe('audio');
});
