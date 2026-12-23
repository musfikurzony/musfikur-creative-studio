import type { Project } from '../project/schema';
import { EditError } from '../project/EditError';
import { requireClip, trackLane, withLane, type EditResult } from '../timeline/edit';
import { cutLane } from '../timeline/lane';
import { sourceLength, type Clip } from '../timeline/timeline';
import { frameToMicros, microsToFrame, micros } from '../time/micros';

const BINS = 8;

/** How different two small pictures are, from 0 to 1. Counts colors as well as where they are, so movement alone stays low. */
export function difference(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  const [first, second] = [new Float64Array(BINS * 3), new Float64Array(BINS * 3)];
  let apart = 0;
  const pixels = a.length / 4;
  for (let i = 0; i < a.length; i += 4) {
    for (let channel = 0; channel < 3; channel++) {
      const [x, y] = [a[i + channel] as number, b[i + channel] as number];
      apart += Math.abs(x - y);
      const [p, q] = [channel * BINS + (x >> 5), channel * BINS + (y >> 5)];
      first[p] = (first[p] as number) + 1;
      second[q] = (second[q] as number) + 1;
    }
  }
  const colors = first.reduce((sum, count, bin) => sum + Math.abs(count - (second[bin] as number)), 0) / (pixels * 6);
  return Math.min(1, (apart / (pixels * 3 * 255)) * 1.5 + colors * 0.5);
}

export type Sensitivity = 'few' | 'normal' | 'many';
const LIMITS: Record<Sensitivity, number> = { few: 0.4, normal: 0.25, many: 0.14 };

/** Between which pictures a new scene begins. `changes[i]` is the difference between pictures i and i + 1. */
export function findCuts(changes: readonly number[], sensitivity: Sensitivity): number[] {
  return changes.flatMap((change, i) => {
    const around = [...changes.slice(Math.max(0, i - 6), i), ...changes.slice(i + 1, i + 7)].sort((a, b) => a - b);
    const usual = around[Math.floor(around.length / 2)] ?? 0;
    return change > LIMITS[sensitivity] && change > usual * 2.5 ? [i] : [];
  });
}

/** When a moment of the file is seen on the timeline, in microseconds. */
export const timelineTimeOf = (clip: Clip, sourceTime: number): number => {
  const into = (sourceTime - clip.sourceStart) / clip.speed;
  return clip.start + (clip.reversed ? sourceLength(clip) / clip.speed - into : into);
};

/** Splits a clip at moments of its file, in microseconds. */
export function splitAtScenes(project: Project, clipId: string, moments: readonly number[]): EditResult & { pieces: number } {
  const clip = requireClip(project, clipId);
  const { frameRate } = project.settings;
  const cuts = new Set(moments.map((moment) => frameToMicros(microsToFrame(micros(timelineTimeOf(clip, moment)), frameRate), frameRate)));
  const before = trackLane(project, clip.trackId);
  const after = [...cuts].filter((time) => time > clip.start && time < clip.start + clip.duration).reduce<Clip[]>(cutLane, before);
  const pieces = after.length - before.length + 1;
  if (pieces === 1) throw new EditError('No change of scene was found in this clip.');
  return { project: withLane(project, clip.trackId, after), pieces };
}
