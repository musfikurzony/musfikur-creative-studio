import { expect, it } from 'vitest';
import { addAssets } from '../project/assets';
import { createProject } from '../project/createProject';
import { defaultSettings } from '../project/presets';
import type { Project } from '../project/schema';
import { micros } from '../time/micros';
import { sampleItem } from '@/test/mediaSamples';
import * as edit from './edit';
import { filmstripSlots } from './filmstrip';
import { layersAt, sourceTimeAt } from './picture';
import { hasSound, type Clip } from './timeline';
import { addTrack, shownTracks, updateTrack } from './tracks';

const S = 1_000_000;
const items = [
  sampleItem('song'),
  sampleItem('film', { kind: 'video', mimeType: 'video/mp4', duration: micros(10 * S) }),
  sampleItem('photo', { kind: 'image', mimeType: 'image/png', duration: null, audioCodec: null }),
];
const base = addAssets(createProject('Demo', defaultSettings()), items);
const film = edit.appendPicture(base, 'film').project;
const only = (project: Project) => project.clips[0] as Clip;
const seen = (project: Project, seconds: number) => layersAt(project, seconds * S).map(({ clip, motion }) => [clip.assetId, Math.round(motion.opacity * 100) / 100]);

it('puts pictures on video tracks and sounds on audio tracks', () => {
  const both = edit.appendPicture(edit.appendAudioClip(film, 'song').project, 'photo').project;
  expect(shownTracks(both).map((track) => track.name)).toEqual(['Video 1', 'Audio 1']);
  const [song, photo] = ['song', 'photo'].map((id) => both.clips.find((clip) => clip.assetId === id)) as [Clip, Clip];
  expect(photo).toMatchObject({ start: 10 * S, duration: edit.DEFAULT_STILL, still: true });
  expect([hasSound(song), hasSound(photo), hasSound(only(film))]).toEqual([true, false, true]);
  expect(() => edit.moveClip(both, song.id, 0, photo.trackId)).toThrow('Pictures belong');
  expect(() => edit.appendPicture(base, 'song')).toThrow('Only videos and images');
  expect(() => edit.appendAudioClip(base, 'photo')).toThrow('Only files with sound');
});

it('stretches a still picture to any length, in both directions', () => {
  const project = edit.appendPicture(base, 'photo').project;
  const longer = edit.trimClip(project, only(project).id, 'end', 60 * S).project;
  const later = edit.moveClip(longer, only(project).id, 100 * S).project;
  const { start, duration, sourceStart } = only(edit.trimClip(later, only(project).id, 'start', 10 * S).project);
  expect([start, duration, sourceStart]).toEqual([10 * S, 150 * S, 0]);
  const halves = edit.split(project, undefined, 2 * S).project;
  expect(edit.join(halves, { clipId: only(halves).id }).project.clips).toHaveLength(1);
  expect(() => edit.setSpeed(project, only(project).id, 2)).toThrow('still picture');
});

it('shows higher tracks in front, and leaves out hidden ones', () => {
  const { project, track } = addTrack(film, 'video');
  const both = edit.appendPicture(project, 'photo', track.id).project;
  expect(seen(both, 1)).toEqual([['film', 1], ['photo', 1]]);
  expect(seen(both, 7)).toEqual([['film', 1]]);
  expect(seen(updateTrack(both, track.id, { hidden: true }).project, 1)).toEqual([['film', 1]]);
  expect(seen(both, 10)).toEqual([]);
});

it('dissolves where two clips overlap', () => {
  const two = edit.appendPicture(film, 'photo').project;
  const overlapped = edit.moveClip(two, (two.clips[1] as Clip).id, 8 * S).project;
  expect(seen(overlapped, 7.9)).toEqual([['film', 1]]);
  expect(seen(overlapped, 8.5)).toEqual([['film', 1], ['photo', 0.25]]);
  expect(seen(overlapped, 10)).toEqual([['photo', 1]]);
});

it('finds the moment of the file for trimmed, fast and reversed clips', () => {
  const clip = { ...only(film), start: micros(5 * S), sourceStart: micros(S), duration: micros(4 * S), speed: 2 };
  // Always a millisecond inside the frame.
  expect(sourceTimeAt(clip, 6 * S)).toBe(3 * S + 1000);
  expect(sourceTimeAt({ ...clip, reversed: true }, 5 * S)).toBe(9 * S - 1000);
  expect(sourceTimeAt({ ...clip, reversed: true }, 6 * S)).toBe(7 * S - 1000);
  expect(sourceTimeAt({ ...clip, still: true }, 7 * S)).toBe(S + 1000);
});

it('detaches the sound to a free audio track', () => {
  const detached = edit.detachSound(film, only(film).id);
  const [picture, sound] = detached.project.clips as [Clip, Clip];
  expect([picture.muted, sound.muted]).toEqual([true, false]);
  expect([sound.start, sound.duration, sound.assetId]).toEqual([0, 10 * S, 'film']);
  expect(shownTracks(detached.project)[1]?.id).toBe(sound.trackId);
  expect(() => edit.detachSound(detached.project, picture.id)).toThrow('no sound');
  // The first audio track is taken, so it goes on a new one.
  const busy = edit.appendAudioClip(film, 'song').project;
  expect(shownTracks(edit.detachSound(busy, only(busy).id).project)).toHaveLength(3);
});

it('pastes onto a track of the right kind, whatever track is selected', () => {
  const withSong = edit.appendAudioClip(film, 'song').project;
  const song = withSong.clips.find((clip) => clip.assetId === 'song') as Clip;
  const clipboard = edit.copy(withSong, { clipId: only(film).id });
  const pasted = edit.paste(withSong, clipboard, 10 * S, undefined, song.trackId).project;
  expect(pasted.clips.filter((clip) => clip.trackId === only(film).trackId)).toHaveLength(2);
});

it('chooses pictures for the visible part of a clip only', () => {
  const clip = { ...only(film), sourceStart: micros(1.3 * S), duration: micros(8 * S) };
  const slots = filmstripSlots(clip, 100, 80, 160, 400);
  expect(slots.map(({ x }) => x)).toEqual([160, 240, 320]);
  expect(slots.map(({ time }) => time / S)).toEqual([2.5, 3.5, 4.5]);
  expect(filmstripSlots(clip, 100, 80, 0, 10)[0]?.time).toBe(1.3 * S);
});

it('freezes the frame under the playhead and moves the rest along', () => {
  const { project, selectClip } = edit.freezeFrame(film, micros(4.51 * S));
  const lane = edit.trackLane(project, only(film).trackId);
  // At 30 frames a second, frame 135 is on screen, which begins at 4.5 seconds.
  expect(lane.map(({ start, duration, sourceStart, still }) => [start / S, duration / S, sourceStart / S, still])).toEqual([
    [0, 4.5, 0, false],
    [4.5, 3, 4.5, true],
    [7.5, 5.5, 4.5, false],
  ]);
  expect(lane[1]?.id).toBe(selectClip);
  expect(layersAt(project, 6 * S).map(({ clip }) => sourceTimeAt(clip, 6 * S))).toEqual([4.5 * S + 1000]);
  expect(() => edit.freezeFrame(film, micros(11 * S))).toThrow('Put the playhead');
});

it('places a picture and only joins pieces that are placed alike', () => {
  const halves = edit.split(film, undefined, 2 * S).project;
  const moved = edit.setPicture(halves, only(halves).id, () => ({ x: 0.25 })).project;
  expect(only(moved).picture).toMatchObject({ x: 0.25, scale: 1 });
  expect(() => edit.join(moved, { clipId: only(halves).id })).toThrow('same recording');
});
