import { createId } from '../project/createProject';
import { micros, type Micros } from '../time/micros';
import { moveKeys } from './keys';
import { moveLines } from '../visualizer/settings';
import { clipEnd, sourceLength, type Clip } from './timeline';

/**
 * A lane is the clips of one track, sorted by start time.
 *
 * Neighbouring clips may overlap, and an overlap *is* a crossfade: nothing else is stored for it.
 * Every function here keeps these rules, which make crossfades unambiguous:
 * - no clip lies inside another one
 * - at most two clips sound at the same time
 */
export type Lane = readonly Clip[];

/** Shorter clips could not be grabbed or heard. */
export const MIN_CLIP_DURATION = 10_000;

export const sortLane = (clips: Lane): Clip[] => [...clips].sort((a, b) => a.start - b.start);

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

/** Shortens fades that no longer fit. The fade in goes first, because it is heard first. */
export function fitFades(clip: Clip): Clip {
  const fadeIn = micros(Math.min(clip.fadeIn, clip.duration));
  return { ...clip, fadeIn, fadeOut: micros(Math.min(clip.fadeOut, clip.duration - fadeIn)) };
}

/**
 * Moves the edges of a clip to `from` and `to`, measured from its current start.
 * What is heard at any moment on the timeline stays the same, also for reversed clips.
 */
export function resizeClip(clip: Clip, from: number, to: number): Clip {
  return fitFades({
    ...clip,
    start: micros(clip.start + from),
    duration: micros(to - from),
    keys: moveKeys(clip.keys, (time) => time - from),
    visual: moveLines(clip.visual, -from),
    sourceStart: clip.still ? clip.sourceStart : micros(clip.sourceStart + (clip.reversed ? clip.duration - to : from) * clip.speed),
  });
}

/** Like resizeClip, for cutting pieces out: a fade or an entrance stays only on an edge that was not cut. */
export function sliceClip(clip: Clip, from: number, to: number): Clip {
  const [first, last] = [from === 0, to === clip.duration];
  return resizeClip(
    {
      ...clip,
      fadeIn: first ? clip.fadeIn : micros(0),
      fadeOut: last ? clip.fadeOut : micros(0),
      enter: first ? clip.enter : { ...clip.enter, type: 'none' },
      leave: last ? clip.leave : { ...clip.leave, type: 'none' },
    },
    from,
    to,
  );
}

/** Makes sure no clip crosses `time`. Inside a crossfade, the first clip ends and the second begins there. */
export function cutLane(lane: Lane, time: number): Clip[] {
  const crossing = lane.filter((clip) => clip.start < time && clipEnd(clip) > time);
  return lane.flatMap((clip) => {
    const index = crossing.indexOf(clip);
    if (index < 0) return [clip];
    const at = time - clip.start;
    const before = sliceClip(clip, 0, at);
    const after = sliceClip(clip, at, clip.duration);
    if (crossing.length === 2) return index === 0 ? [before] : [after];
    // Exactly at the edge of a crossfade, a half would lie inside the neighbour, which already covers it.
    const pieces: Clip[] = [];
    if (!lane.some((other) => clipEnd(other) === time && other.start < clip.start)) pieces.push(before);
    if (!lane.some((other) => other.start === time)) pieces.push(pieces.length ? { ...after, id: createId() } : after);
    return pieces;
  });
}

export const isInside = (clip: Clip, start: number, end: number): boolean => clip.start >= start && clipEnd(clip) <= end;

const shift = (clip: Clip, by: number): Clip => ({ ...clip, start: micros(clip.start + by) });

/** Moves everything from `time` on. The caller has cut the lane there. */
export const shiftFrom = (lane: Lane, time: number, by: number): Clip[] =>
  lane.map((clip) => (clip.start >= time ? shift(clip, by) : clip));

/** Removes a stretch of time, either leaving silence or closing the gap. */
export function removeSpan(lane: Lane, start: number, end: number, closeGap: boolean): Clip[] {
  const rest = cutLane(cutLane(lane, start), end).filter((clip) => !isInside(clip, start, end));
  return closeGap ? shiftFrom(rest, end, start - end) : rest;
}

/** Makes room at `time` and puts clips there. Their start times count from `time`. */
export const insertClips = (lane: Lane, time: number, length: number, clips: Lane): Clip[] =>
  sortLane([...shiftFrom(cutLane(lane, time), time, length), ...clips.map((clip) => shift(clip, time))]);

/** The allowed start time closest to `wanted`. `others` is the lane without the clip. */
export function nearestStart(others: Lane, duration: number, wanted: number): Micros {
  let best = Infinity;
  for (let index = 0; index <= others.length; index++) {
    const [beforePrevious, previous, next, afterNext] = [others[index - 2], others[index - 1], others[index], others[index + 1]];
    if (previous && next && clipEnd(previous) > next.start) continue;
    const low = Math.max(
      0,
      previous ? previous.start + MIN_CLIP_DURATION : 0,
      previous ? clipEnd(previous) + MIN_CLIP_DURATION - duration : 0,
      beforePrevious ? clipEnd(beforePrevious) : 0,
    );
    const high = Math.min(
      next ? next.start - MIN_CLIP_DURATION : Infinity,
      next ? clipEnd(next) - MIN_CLIP_DURATION - duration : Infinity,
      afterNext ? afterNext.start - duration : Infinity,
    );
    if (low > high) continue;
    const candidate = clamp(wanted, low, high);
    if (Math.abs(candidate - wanted) < Math.abs(best - wanted)) best = candidate;
  }
  return micros(best);
}

/** How far each edge of a clip can be dragged, given its neighbours and the length of its file. */
export function edgeLimits(lane: Lane, clip: Clip, sourceDuration: number) {
  const index = lane.indexOf(clip);
  const [beforePrevious, previous, next, afterNext] = [lane[index - 2], lane[index - 1], lane[index + 1], lane[index + 2]];
  const unusedBefore = clip.still ? Infinity : Math.floor(clip.sourceStart / clip.speed);
  const unusedAfter = clip.still ? Infinity : Math.max(0, Math.floor((sourceDuration - clip.sourceStart - sourceLength(clip)) / clip.speed));
  const end = clipEnd(clip);
  return {
    start: {
      low: Math.max(
        0,
        clip.start - (clip.reversed ? unusedAfter : unusedBefore),
        previous ? previous.start + MIN_CLIP_DURATION : 0,
        beforePrevious ? clipEnd(beforePrevious) : 0,
      ),
      high: Math.min(end - MIN_CLIP_DURATION, next ? next.start - MIN_CLIP_DURATION : Infinity),
    },
    end: {
      low: Math.max(clip.start + MIN_CLIP_DURATION, previous ? clipEnd(previous) + MIN_CLIP_DURATION : 0),
      high: Math.min(
        end + (clip.reversed ? unusedBefore : unusedAfter),
        next ? clipEnd(next) - MIN_CLIP_DURATION : Infinity,
        afterNext ? afterNext.start : Infinity,
      ),
    },
  };
}

const PLAY_KEYS = ['gain', 'speed', 'keepPitch', 'pitch', 'still', 'muted'] as const;
const LOOK_KEYS = ['picture', 'look', 'text'] as const;
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Whether `second` carries on exactly where `first` stops, in time and in the file. */
export function continues(first: Clip, second: Clip): boolean {
  if (first.assetId !== second.assetId || first.reversed !== second.reversed || clipEnd(first) !== second.start) return false;
  if (PLAY_KEYS.some((key) => first[key] !== second[key])) return false;
  if (LOOK_KEYS.some((key) => !same(first[key], second[key]))) return false;
  if (!same(first.visual, moveLines(second.visual, first.duration))) return false;
  if (!same(first.keys, moveKeys(second.keys, (time) => time + first.duration))) return false;
  const [earlier, later] = first.reversed ? [second, first] : [first, second];
  // At other speeds than 1, cuts are rounded to whole microseconds.
  return Math.abs(earlier.sourceStart + sourceLength(earlier) - later.sourceStart) <= (first.speed === 1 ? 0 : 3);
}

export const joinPair = (first: Clip, second: Clip): Clip =>
  fitFades({
    ...first,
    duration: micros(first.duration + second.duration),
    sourceStart: micros(Math.min(first.sourceStart, second.sourceStart)),
    fadeOut: second.fadeOut,
    leave: second.leave,
  });

/** Clips with the fades that are heard: their own, or the overlap with a neighbour when that is longer. */
export function withCrossfades(lane: Lane): Clip[] {
  return lane.map((clip, index) => {
    const previous = lane[index - 1];
    const next = lane[index + 1];
    const overlapIn = previous ? Math.max(0, clipEnd(previous) - clip.start) : 0;
    const overlapOut = next ? Math.max(0, clipEnd(clip) - next.start) : 0;
    const fadeIn = Math.max(overlapIn, Math.min(clip.fadeIn, clip.duration - overlapOut));
    const fadeOut = Math.max(overlapOut, Math.min(clip.fadeOut, clip.duration - fadeIn));
    // The same object if possible, so that only clips that changed are drawn again.
    return fadeIn === clip.fadeIn && fadeOut === clip.fadeOut ? clip : { ...clip, fadeIn: micros(fadeIn), fadeOut: micros(fadeOut) };
  });
}

/** Whether the rules at the top of this file hold. */
export const isValidLane = (lane: Lane): boolean =>
  lane.every((clip, index) => {
    const [next, afterNext] = [lane[index + 1], lane[index + 2]];
    if (next && (next.start <= clip.start || clipEnd(next) <= clipEnd(clip))) return false;
    return !afterNext || afterNext.start >= clipEnd(clip);
  });
