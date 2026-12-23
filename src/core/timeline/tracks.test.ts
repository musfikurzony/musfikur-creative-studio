import { expect, it } from 'vitest';
import { sampleItem } from '@/test/mediaSamples';
import { addAssets } from '../project/assets';
import { createProject } from '../project/createProject';
import { parseProject } from '../project/migrations';
import { defaultSettings } from '../project/presets';
import * as edit from './edit';
import { mixTracks } from './mix';
import { addTrack, moveTrack, removeTrack, updateTrack } from './tracks';

const base = addAssets(createProject('Demo', defaultSettings()), [sampleItem('a')]);
const one = addTrack(base);
const two = addTrack(one.project);
const [first, second] = [one.track.id, two.track.id];
const project = edit.appendAudioClip(edit.appendAudioClip(two.project, 'a', first).project, 'a', second).project;
const names = (p: typeof project) => p.tracks.map((track) => track.name);
const clipOn = (p: typeof project, trackId: string) => edit.trackLane(p, trackId);

it('adds, renames, reorders and removes tracks', () => {
  expect(names(project)).toEqual(['Audio 1', 'Audio 2']);
  expect(names(updateTrack(project, second, { name: '  Lead   voice ' }).project)).toEqual(['Audio 1', 'Lead voice']);
  expect(() => updateTrack(project, second, { name: ' ' })).toThrow('name');
  expect(names(moveTrack(project, second, 0).project)).toEqual(['Audio 2', 'Audio 1']);
  const removed = removeTrack(project, first).project;
  expect([names(removed), removed.clips.length]).toEqual([['Audio 2'], 1]);
  // The freed number is not given to two tracks.
  expect(addTrack(removed).track.name).toBe('Audio 3');
  expect(parseProject(project)).toEqual(project);
});

it('moves clips between tracks, side by side in time', () => {
  const clip = clipOn(project, first)[0]?.id ?? '';
  const moved = edit.moveClip(project, clip, 500_000, second).project;
  expect(clipOn(moved, first)).toEqual([]);
  expect(clipOn(moved, second).map((c) => c.start)).toHaveLength(2);
  const empty = edit.moveClip(project, clip, 500_000).project;
  expect(clipOn(empty, first)[0]?.start).toBe(500_000);
});

it('refuses every edit on a locked track', () => {
  const locked = updateTrack(project, first, { locked: true }).project;
  const target = { clipId: clipOn(project, first)[0]?.id ?? '' };
  const other = { clipId: clipOn(project, second)[0]?.id ?? '' };
  const attempts = [
    () => edit.moveClip(locked, target.clipId, 9),
    () => edit.moveClip(locked, target.clipId, 9, second),
    () => edit.moveClip(locked, other.clipId, 9, first),
    () => edit.trimClip(locked, target.clipId, 'end', 1_000_000),
    () => edit.setFade(locked, target.clipId, 'fadeIn', 9),
    () => edit.split(locked, target, 1_000_000),
    () => edit.remove(locked, target),
    () => edit.silence(locked, target),
    () => edit.reverse(locked, target),
    () => edit.duplicate(locked, target),
    () => edit.paste(locked, edit.copy(locked, target), 0, undefined, first),
    () => edit.appendAudioClip(locked, 'a', first),
    () => removeTrack(locked, first),
  ];
  for (const attempt of attempts) expect(attempt).toThrow('locked');
  expect(() => edit.remove(locked, other)).not.toThrow();
});

it('works out what is heard from mute, solo and volume', () => {
  const gains = (p: typeof project) => [...mixTracks(p.tracks).values()].map((mix) => Math.round(mix.gain * 100) / 100);
  expect(gains(project)).toEqual([1, 1]);
  expect(gains(updateTrack(project, first, { muted: true }).project)).toEqual([0, 1]);
  expect(gains(updateTrack(project, first, { solo: true, volume: -6 }).project)).toEqual([0.5, 0]);
  expect(gains(updateTrack(project, first, { solo: true, muted: true }).project)).toEqual([0, 0]);
  expect(gains(updateTrack(project, first, { volume: -60 }).project)).toEqual([0, 1]);
});
