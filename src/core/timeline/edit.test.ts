import { describe, expect, it } from 'vitest';
import { EditError } from '../project/EditError';
import { sampleItem } from '@/test/mediaSamples';
import { addAssets, replaceAsset } from '../project/assets';
import { createProject } from '../project/createProject';
import { parseProject } from '../project/migrations';
import { defaultSettings } from '../project/presets';
import type { Project } from '../project/schema';
import { micros } from '../time/micros';
import * as edit from './edit';
import { fadeGain } from './fade';
import { findAudioTrack } from './tracks';
import { clipEnd, sourceLength, timelineDuration, type Clip } from './timeline';

const S = 1_000_000;
const base = addAssets(createProject('Demo', defaultSettings()), [
  sampleItem('a', { duration: micros(10 * S) }),
  sampleItem('b', { duration: micros(4 * S) }),
  sampleItem('silent', { duration: micros(0) }),
  sampleItem('photo', { kind: 'image', duration: null }),
]);
const add = (project: Project, ...ids: string[]) => ids.reduce((p, id) => edit.appendAudioClip(p, id).project, project);
const trackId = (project: Project) => findAudioTrack(project)?.id ?? '';
const lane = (project: Project) => edit.trackLane(project, trackId(project));
const id = (project: Project, index: number) => lane(project)[index]?.id ?? '';
const range = (project: Project, start: number, end: number) => ({
  trackId: trackId(project),
  range: { start: micros(start * S), end: micros(end * S) },
});
const show = (project: Project) => lane(project).map((c) => [c.assetId, c.start / S, clipEnd(c) / S, c.sourceStart / S]);

/** What is heard at a moment: which file, where in it, and how loud. */
const heard = (project: Project, time: number) =>
  edit
    .audibleClips(project)
    .filter((c) => c.start <= time && clipEnd(c) > time)
    .map((c) => {
      const into = time - c.start;
      const source = c.reversed ? c.sourceStart + c.duration - into : c.sourceStart + into;
      return `${c.assetId}@${source}×${fadeGain(c, into).toFixed(6)}`;
    });

const two = add(base, 'a', 'b');

describe('adding, moving and trimming', () => {
  it('places sounds one after another on one track', () => {
    expect(show(two)).toEqual([['a', 0, 10, 0], ['b', 10, 14, 0]]);
    expect(two.tracks).toHaveLength(1);
    expect(timelineDuration(two)).toBe(14 * S);
    expect(parseProject(two)).toEqual(two);
    expect(base.clips).toEqual([]);
  });
  it.each(['silent', 'photo', 'unknown'])('refuses to add %s', (asset) => {
    expect(() => edit.appendAudioClip(base, asset)).toThrow();
  });
  it('moves freely, and overlapping a neighbour makes an equal-power crossfade', () => {
    expect(show(edit.moveClip(two, id(two, 1), 20 * S).project)[1]).toEqual(['b', 20, 24, 0]);
    const overlapped = edit.moveClip(two, id(two, 1), 9 * S).project;
    const [a, b] = edit.audibleClips(overlapped) as [Clip, Clip];
    expect([a.fadeOut, b.fadeIn]).toEqual([S, S]);
    for (const t of [0.1, 0.5, 0.8]) {
      const power = fadeGain(a, (9 + t) * S) ** 2 + fadeGain(b, t * S) ** 2;
      expect(power).toBeCloseTo(1);
    }
    // Nothing is stored for it, so moving away removes it.
    expect(edit.audibleClips(edit.moveClip(overlapped, id(two, 1), 12 * S).project).every((c) => !c.fadeIn && !c.fadeOut)).toBe(true);
  });
  it('never puts a clip inside another one', () => {
    const [, b] = lane(edit.moveClip(two, id(two, 1), 3 * S).project) as [Clip, Clip];
    expect(clipEnd(b)).toBeGreaterThan(10 * S);
  });
  it('trims without moving what is heard, and reveals it again', () => {
    const trimmed = edit.trimClip(edit.trimClip(two, id(two, 0), 'start', 2 * S).project, id(two, 0), 'end', 7 * S).project;
    expect(show(trimmed)[0]).toEqual(['a', 2, 7, 2]);
    expect(show(edit.trimClip(trimmed, id(two, 0), 'start', -5 * S).project)[0]).toEqual(['a', 0, 7, 0]);
    expect(show(edit.trimClip(trimmed, id(two, 0), 'end', 99 * S).project)[0]).toEqual(['a', 2, 10, 2]);
  });
});

describe('cutting and pasting', () => {
  it('splits without changing anything audible, forwards and reversed, and joins again', () => {
    for (const source of [two, edit.reverse(two, { clipId: id(two, 0) }).project]) {
      const pieces = edit.split(edit.split(source, undefined, 3 * S).project, undefined, 6 * S).project;
      expect(lane(pieces)).toHaveLength(4);
      for (let t = 0; t < 14 * S; t += 123_457) expect(heard(pieces, t)).toEqual(heard(source, t));
      expect(lane(edit.join(pieces, { clipId: id(pieces, 1) }).project)).toHaveLength(2);
      expect(show(edit.join(pieces, range(pieces, 0, 14)).project)).toEqual(show(source));
    }
    expect(() => edit.split(two, undefined, 20 * S)).toThrow('playhead');
    expect(() => edit.join(two, { clipId: id(two, 0) })).toThrow('same recording');
  });
  it('deletes a stretch and closes the gap, or leaves silence', () => {
    expect(show(edit.remove(two, range(two, 2, 5)).project)).toEqual([['a', 0, 2, 0], ['a', 2, 7, 5], ['b', 7, 11, 0]]);
    expect(show(edit.silence(two, range(two, 2, 5)).project)).toEqual([['a', 0, 2, 0], ['a', 5, 10, 5], ['b', 10, 14, 0]]);
    expect(show(edit.remove(two, { clipId: id(two, 0) }).project)).toEqual([['b', 0, 4, 0]]);
    expect(show(edit.silence(two, { clipId: id(two, 0) }).project)).toEqual([['b', 10, 14, 0]]);
  });
  it('pastes at the playhead, over a selection, and into another project', () => {
    const board = edit.copy(two, range(two, 8, 11));
    expect(board.length).toBe(3 * S);
    const pasted = edit.paste(two, board, 1 * S);
    expect(show(pasted.project)).toEqual([['a', 0, 1, 0], ['a', 1, 3, 8], ['b', 3, 4, 0], ['a', 4, 13, 1], ['b', 13, 17, 0]]);
    expect(pasted.playhead).toBe(4 * S);
    expect(show(edit.paste(two, board, 0, range(two, 0, 14).range).project)).toEqual([['a', 0, 2, 8], ['b', 2, 3, 0]]);
    const other = edit.paste(createProject('Other', defaultSettings()), board, 0).project;
    expect(other.assets.map((a) => a.id)).toEqual(['a', 'b']);
    expect(new Set(pasted.project.clips.map((c) => c.id)).size).toBe(5);
  });
  it('duplicates right after the original', () => {
    expect(show(edit.duplicate(two, { clipId: id(two, 0) }).project)).toEqual([['a', 0, 10, 0], ['a', 10, 20, 0], ['b', 20, 24, 0]]);
  });
  it('keeps only the selection of the clips it touches', () => {
    expect(show(edit.trimToRange(two, range(two, 2, 5)).project)).toEqual([['a', 2, 5, 2], ['b', 10, 14, 0]]);
  });
});

describe('shaping', () => {
  it('reverses a stretch like a mirror, and twice gives the original', () => {
    const once = edit.reverse(two, range(two, 8, 12)).project;
    expect(show(once)).toEqual([['a', 0, 8, 0], ['b', 8, 10, 0], ['a', 10, 12, 8], ['b', 12, 14, 2]]);
    const twice = edit.reverse(once, range(two, 8, 12)).project;
    for (let t = 0; t < 14 * S; t += 123_457) expect(heard(twice, t)).toEqual(heard(two, t));
  });
  it('fades a clip, or over the selection', () => {
    expect(lane(edit.fade(two, { clipId: id(two, 0) }, 'fadeIn').project)[0]?.fadeIn).toBe(S);
    const faded = edit.fade(two, range(two, 4, 7), 'fadeOut').project;
    expect(lane(faded).map((c) => c.fadeOut / S)).toEqual([3, 0, 0]);
    expect(lane(edit.setFade(edit.setFade(two, id(two, 1), 'fadeIn', 3 * S).project, id(two, 1), 'fadeOut', 2 * S).project)[1]).toMatchObject({
      fadeIn: 2 * S,
      fadeOut: 2 * S,
    });
  });
  it('crossfades two clips by pulling the later one closer', () => {
    const faded = edit.crossfade(two, { clipId: id(two, 0) }).project;
    expect(show(faded)[1]).toEqual(['b', 9, 13, 0]);
    expect(() => edit.crossfade(faded, { clipId: id(two, 0) })).toThrow('already');
    const single = add(base, 'a');
    expect(() => edit.crossfade(single, { clipId: id(single, 0) })).toThrow('two clips');
    // Removing one side leaves the other without a gap.
    expect(show(edit.remove(faded, { clipId: id(faded, 0) }).project)[0]?.[1]).toBe(0);
  });
});

it('replaces a missing file and keeps the edits', () => {
  const project = edit.trimClip(two, id(two, 0), 'end', 6 * S).project;
  const replaced = replaceAsset(project, 'a', sampleItem('new', { duration: micros(8 * S) }));
  expect(show(replaced)[0]).toEqual(['new', 0, 6, 0]);
  expect(replaced.assets.some((asset) => asset.id === 'a')).toBe(false);
  expect(() => replaceAsset(project, 'a', sampleItem('new', { duration: micros(5 * S) }))).toThrow('too short');
  expect(() => replaceAsset(project, 'a', sampleItem('new', { kind: 'image' }))).toThrow('audio');
});

it('keeps every rule through thousands of random edits', () => {
  let seed = 7;
  const random = (limit: number) => ((seed = (seed * 48271) % 2147483647) / 2147483647) * limit;
  const done: Record<string, number> = {};
  for (let round = 0; round < 60; round++) {
    let project = add(base, 'a', 'b', 'a');
    for (let step = 0; step < 60; step++) {
      const clips = lane(project);
      const clip = clips[Math.floor(random(clips.length))];
      if (!clip) break;
      const total = timelineDuration(project);
      const from = random(total / S);
      const target = random(1) < 0.5 ? { clipId: clip.id } : range(project, from, from + 0.01 + random(3));
      const time = micros(random(total * 1.1));
      const commands: Record<string, () => edit.EditResult> = {
        move: () => edit.moveClip(project, clip.id, time),
        trimStart: () => edit.trimClip(project, clip.id, 'start', time),
        trimEnd: () => edit.trimClip(project, clip.id, 'end', time),
        split: () => edit.split(project, 'range' in target ? target : undefined, time),
        remove: () => edit.remove(project, target),
        silence: () => edit.silence(project, target),
        paste: () => edit.paste(project, edit.copy(project, target), time),
        duplicate: () => edit.duplicate(project, target),
        reverse: () => edit.reverse(project, target),
        fadeIn: () => edit.fade(project, target, 'fadeIn'),
        fadeOut: () => edit.fade(project, target, 'fadeOut'),
        crossfade: () => edit.crossfade(project, target),
        join: () => edit.join(project, target),
        speed: () => edit.setSpeed(project, clip.id, 0.5 + random(2)),
        level: () => edit.setClipSound(project, clip.id, { gain: Math.round(random(6)) }),
        trimToRange: () => edit.trimToRange(project, range(project, from, from + 2)),
      };
      const names = Object.keys(commands);
      const name = names[Math.floor(random(names.length))] as string;
      try {
        project = (commands[name] as () => edit.EditResult)().project;
        done[name] = (done[name] ?? 0) + 1;
      } catch (error) {
        // Refusals have a message for the user. Anything else is a bug.
        expect(error).toBeInstanceOf(EditError);
        continue;
      }
      const after = lane(project);
      const lengths: Record<string, number> = { a: 10 * S, b: 4 * S };
      after.forEach((c, i) => {
        const context = `${name} in round ${round}, step ${step}`;
        expect(c.duration, context).toBeGreaterThan(0);
        expect(c.start, context).toBeGreaterThanOrEqual(0);
        expect(c.sourceStart, context).toBeGreaterThanOrEqual(0);
        // Cuts at other speeds are rounded to whole microseconds.
        expect(c.sourceStart + sourceLength(c), context).toBeLessThanOrEqual((lengths[c.assetId ?? ''] ?? 0) + 5);
        expect(c.fadeIn + c.fadeOut, context).toBeLessThanOrEqual(c.duration);
        const [next, afterNext] = [after[i + 1], after[i + 2]];
        if (next) expect(clipEnd(c), context).toBeLessThan(clipEnd(next));
        if (next) expect(c.start, context).toBeLessThan(next.start);
        if (afterNext) expect(clipEnd(c), context).toBeLessThanOrEqual(afterNext.start);
      });
      expect(new Set(after.map((c) => c.id)).size).toBe(after.length);
    }
    expect(parseProject(project)).toEqual(project);
  }
  expect(Object.keys(done)).toHaveLength(16);
});

it('changes speed and moves what follows', () => {
  const project = add(base, 'a', 'b');
  const [first, second] = lane(project);
  const fast = lane(edit.setSpeed(project, first?.id ?? '', 2).project);
  expect(fast.map((c) => [c.start / S, c.duration / S])).toEqual([[0, 5], [5, 4]]);
  expect(fast[1]?.id).toBe(second?.id);
  // Cut in half, both pieces still use their own part of the file and can be joined again.
  const cut = edit.split({ ...project, clips: fast }, undefined, 2 * S).project;
  expect(lane(cut).slice(0, 2).map((c) => [c.sourceStart / S, c.duration / S])).toEqual([[0, 2], [4, 3]]);
  expect(lane(edit.join(cut, { clipId: first?.id ?? '' }).project)).toHaveLength(2);
});

it('places a recording without disturbing other sounds', () => {
  const project = add(base, 'a');
  const beside = edit.placeRecording(project, 'b', 12 * S, S / 10).project;
  expect(beside.tracks).toHaveLength(1);
  expect(lane(beside)[1]).toMatchObject({ start: 12 * S, duration: 3.9 * S, sourceStart: S / 10 });
  const over = edit.placeRecording(project, 'b', 3 * S, 0).project;
  expect(over.tracks.map((t) => t.name)).toEqual(['Audio 1', 'Audio 2']);
  expect(lane(over)).toHaveLength(1);
});
