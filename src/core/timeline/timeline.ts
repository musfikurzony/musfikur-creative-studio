import type { Project } from '../project/schema';
import { micros, type Micros } from '../time/micros';

export type Clip = Project['clips'][number];
export type Track = Project['tracks'][number];

/** The sound of a file as it is. */
export const PLAIN_SOUND = { gain: 0, speed: 1, keepPitch: true, pitch: 0 } satisfies Partial<Clip>;

/** How much of the file a clip uses. */
export const sourceLength = ({ duration, speed }: Pick<Clip, 'duration' | 'speed'>): number => duration * speed;

export const clipEnd = (clip: Clip): Micros => micros(clip.start + clip.duration);

export const timelineDuration = ({ clips }: Pick<Project, 'clips'>): Micros =>
  micros(clips.reduce((end, clip) => Math.max(end, clipEnd(clip)), 0));
