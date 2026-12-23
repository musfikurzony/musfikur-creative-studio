import { EditError } from '../project/EditError';
import type { Project } from '../project/schema';
import { trackLane, withLane, type EditResult } from '../timeline/edit';
import { continues, joinPair, MIN_CLIP_DURATION, removeSpan, type Lane } from '../timeline/lane';
import type { Clip } from '../timeline/timeline';
import { frameToMicros, type FrameRate } from '../time/micros';

export interface Span {
  start: number;
  end: number;
}

export interface PauseSettings {
  /** In decibels. What is quieter is a pause. */
  below: number;
  /** Shorter pauses stay. In seconds. */
  shortest: number;
  /** How much of a pause stays on each side, so that words are not cut off. In seconds. */
  keep: number;
}

/** A limit between the noise of the room and the voice. */
export function suggestLimit(levels: Float32Array): number {
  const sorted = [...levels].sort((a, b) => a - b);
  const at = (part: number) => sorted[Math.floor((sorted.length - 1) * part)] ?? -60;
  const [quiet, loud] = [Math.max(-75, at(0.08)), at(0.9)];
  return Math.round(Math.max(-65, Math.min(-20, quiet + (loud - quiet) * 0.4)));
}

/** Finds pauses in levels that were measured every `step` seconds. */
export function findPauses(levels: Float32Array, step: number, { below, shortest, keep }: PauseSettings): Span[] {
  const pauses: Span[] = [];
  let since: number | undefined;
  for (let i = 0; i <= levels.length; i++) {
    const quiet = i < levels.length && (levels[i] as number) < below;
    if (quiet) since ??= i;
    else if (since !== undefined) {
      const [start, end] = [since * step, i * step];
      since = undefined;
      if (end - start < shortest) continue;
      // Nothing has to stay before the first word or after the last.
      const span = { start: start === 0 ? 0 : start + keep, end: i === levels.length ? end : end - keep };
      if (span.end - span.start > step) pauses.push(span);
    }
  }
  return pauses;
}

/** Only whole frames, so that picture and sound are cut at the same place. */
export const wholeFrames = (spans: readonly Span[], rate: FrameRate): Span[] =>
  spans.flatMap(({ start, end }) => {
    const [first, last] = [Math.ceil((start * rate.num) / rate.den - 1e-6), Math.floor((end * rate.num) / rate.den + 1e-6)];
    return last > first ? [{ start: frameToMicros(first, rate), end: frameToMicros(last, rate) }] : [];
  });

/** A text or an image that goes on across a cut stays one clip. */
function mend(lane: Lane, cuts: ReadonlySet<number>): Clip[] {
  const mended: Clip[] = [];
  for (const clip of lane) {
    const before = mended.at(-1);
    if (before && clip.still && before.still && cuts.has(clip.start) && continues(before, clip)) mended[mended.length - 1] = joinPair(before, clip);
    else mended.push(clip);
  }
  return mended;
}

/** Takes stretches of time out and closes the gaps, on one track or on all of them. Times are in microseconds. */
export function removeTime(source: Project, spans: readonly Span[], trackId?: string): EditResult {
  if (spans.length === 0) throw new EditError('There is nothing to remove.');
  const cuts = new Set<number>();
  let removed = 0;
  for (const { start, end } of spans) {
    cuts.add(start - removed);
    removed += end - start;
  }
  let project = source;
  for (const track of source.tracks) {
    if (trackId !== undefined && track.id !== trackId) continue;
    const before = trackLane(source, track.id);
    if (before.length === 0) continue;
    const lane = spans.toReversed().reduce<Clip[]>((rest, { start, end }) => removeSpan(rest, start, end, true), before);
    project = withLane(project, track.id, mend(lane.filter((clip) => clip.duration >= MIN_CLIP_DURATION), cuts));
  }
  return { project };
}
