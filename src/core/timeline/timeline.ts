import type { Project } from '../project/schema';
import { micros, type Micros } from '../time/micros';

export type Clip = Project['clips'][number];
export type Track = Project['tracks'][number];

export const clipEnd = (clip: Clip): Micros => micros(clip.start + clip.duration);

export const timelineDuration = ({ clips }: Pick<Project, 'clips'>): Micros =>
  micros(clips.reduce((end, clip) => Math.max(end, clipEnd(clip)), 0));
