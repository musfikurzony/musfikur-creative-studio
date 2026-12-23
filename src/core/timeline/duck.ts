import { EditError } from '../project/EditError';
import type { Project } from '../project/schema';
import { micros } from '../time/micros';
import { trackLane, withLane, type EditResult } from './edit';
import type { Key } from './keys';
import { clipEnd, hasSound } from './timeline';

export interface Span {
  start: number;
  end: number;
}

/** Quieter than this is never speech, in dB. */
const QUIET_DB = -50;
/** Speech goes up and down. What is this much quieter than its loud parts is the room, not the voice. */
const SPEECH_RANGE_DB = 24;
const MIN_PAUSE_SECONDS = 0.4;
const MIN_SPEECH_SECONDS = 0.1;

/**
 * Where someone speaks, in seconds. `levels` are in dB, one for every `step` seconds. The limit follows the
 * recording itself, so noise in the background of a quiet microphone does not count.
 */
export function findSpeech(levels: ArrayLike<number>, step: number): Span[] {
  const sorted = Array.from(levels).sort((a, b) => a - b);
  const loud = sorted[Math.floor(sorted.length * 0.95)] ?? -Infinity;
  const limit = Math.max(QUIET_DB, loud - SPEECH_RANGE_DB);
  const spans: Span[] = [];
  for (let i = 0; i < levels.length; i++) {
    if ((levels[i] as number) < limit) continue;
    const last = spans.at(-1);
    if (last && i * step - last.end < MIN_PAUSE_SECONDS) last.end = (i + 1) * step;
    else spans.push({ start: i * step, end: (i + 1) * step });
  }
  return spans.filter(({ start, end }) => end - start >= MIN_SPEECH_SECONDS - 1e-9);
}

/** In microseconds. The music is down when the first word begins, and comes back slower than it went. */
const DOWN = 300_000;
const UP = 700_000;
const MIN_REST = 500_000;

/**
 * Turns a track down by `amount` decibels while `speech` (in microseconds) is heard. This sets ordinary volume points,
 * which can be changed by hand afterwards, in place of those that were there.
 */
export function duckTrack(project: Project, trackId: string, speech: readonly Span[], amount: number): EditResult {
  const spans: Span[] = [];
  for (const { start, end } of speech) {
    const last = spans.at(-1);
    if (last && start - last.end < DOWN + UP + MIN_REST) last.end = Math.max(last.end, end);
    else spans.push({ start, end });
  }
  let count = 0;
  const lane = trackLane(project, trackId).map((clip) => {
    if (!hasSound(clip)) return clip;
    const near = spans.filter(({ start, end }) => start - DOWN < clipEnd(clip) && end + UP > clip.start);
    count += near.length;
    const point = (time: number, value: number): Key => ({ property: 'gain', time: micros(time - clip.start), value, easing: 'linear' });
    const low = Math.max(-60, clip.gain - amount);
    const points = near.flatMap(({ start, end }) => [point(start - DOWN, clip.gain), point(start, low), point(end, low), point(end + UP, clip.gain)]);
    return { ...clip, keys: [...clip.keys.filter((key) => key.property !== 'gain'), ...points].sort((a, b) => a.time - b.time) };
  });
  if (count === 0) throw new EditError('Nobody speaks while this track plays.');
  return { project: withLane(project, trackId, lane) };
}
