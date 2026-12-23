import { EditError } from '../project/EditError';
import type { Project } from '../project/schema';
import { trackLane, withLane, type EditResult } from '../timeline/edit';
import { resizeClip } from '../timeline/lane';
import type { Clip } from '../timeline/timeline';
import { frameToMicros, micros, microsToFrame, type FrameRate } from '../time/micros';

/** How much a beat may come early or late. Higher keeps a steadier rhythm. */
const STEADY = 100;

/**
 * Finds the moments of the beats, as numbers of steps. Looks for the row of moments that are both strong and about
 * evenly spaced, as described by D. Ellis in "Beat Tracking by Dynamic Programming" (2007).
 */
export function trackBeats(onsets: readonly number[], stepsPerSecond: number, tempo: number): number[] {
  const period = (60 / tempo) * stepsPerSecond;
  const mean = onsets.reduce((sum, value) => sum + value, 0) / Math.max(1, onsets.length);
  const spread = Math.sqrt(onsets.reduce((sum, value) => sum + (value - mean) ** 2, 0) / Math.max(1, onsets.length)) || 1;
  const [nearest, farthest] = [Math.max(1, Math.round(period / 2)), Math.round(period * 2)];
  const costs = Array.from({ length: farthest + 1 }, (_, lag) => (lag < nearest ? 0 : STEADY * Math.log(lag / period) ** 2));
  const scores = new Float64Array(onsets.length);
  const previous = new Int32Array(onsets.length).fill(-1);
  for (let i = 0; i < onsets.length; i++) {
    let best = 0;
    for (let lag = nearest; lag <= farthest && lag <= i; lag++) {
      const score = (scores[i - lag] as number) - (costs[lag] as number);
      if (score > best) {
        best = score;
        previous[i] = i - lag;
      }
    }
    // The first moments compare sound with nothing.
    scores[i] = best + (i < 4 ? 0 : ((onsets[i] as number) - mean) / spread);
  }
  let at = -1;
  for (let i = Math.max(0, onsets.length - Math.round(period)); i < onsets.length; i++) if (at < 0 || (scores[i] as number) > (scores[at] as number)) at = i;
  const beats: number[] = [];
  for (; at >= 0; at = previous[at] as number) beats.push(at);
  // Beats counted into silence before or after the music are not there.
  const heard = (step: number) => onsets.slice(Math.max(0, step - 2), step + 3).some((value) => value > mean * 0.5);
  beats.reverse();
  return beats.slice(Math.max(0, beats.findIndex(heard)), beats.findLastIndex(heard) + 1);
}

/** Makes each clip of a track last a number of beats. Videos are only made shorter, and one that is too short for a beat stays as it is. */
export function fitToBeats(source: Project, trackId: string, beats: readonly number[], every: number, rate: FrameRate): EditResult & { changed: number } {
  const lane = trackLane(source, trackId);
  const first = lane[0];
  if (!first) throw new EditError('There is nothing on this track yet.');
  const moments = [...new Set(beats.map((beat) => frameToMicros(microsToFrame(micros(Math.round(beat)), rate), rate)))];
  let at: number = first.start;
  let changed = 0;
  const next = lane.map((clip): Clip => {
    // A beat right at the start would give a clip of almost no length.
    const ahead = moments.filter((moment) => moment > at + 100_000);
    const reachable = clip.still ? ahead : ahead.filter((moment) => moment - at <= clip.duration);
    const end = reachable[Math.min(every, reachable.length) - 1];
    const fitted = end === undefined ? clip : resizeClip({ ...clip, start: micros(at) }, 0, end - at);
    if (end !== undefined) changed += 1;
    const placed = { ...fitted, start: micros(at) };
    at += placed.duration;
    return placed;
  });
  if (changed === 0) throw new EditError('No clip on this track is long enough to end on a beat of this music.');
  return { project: withLane(source, trackId, next), changed };
}
