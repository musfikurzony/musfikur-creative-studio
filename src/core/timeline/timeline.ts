import type { Project } from '../project/schema';
import { PLAIN_LOOK } from '../color/look';
import { PLAIN_PICTURE } from './placement';
import { micros, type Micros } from '../time/micros';

export type Clip = Project['clips'][number];
export type Track = Project['tracks'][number];

/** A file from its beginning, as it is. */
export const PLAIN_CLIP: Omit<Clip, 'id' | 'trackId' | 'assetId' | 'start' | 'duration'> = {
  sourceStart: 0 as Micros,
  fadeIn: 0 as Micros,
  fadeOut: 0 as Micros,
  reversed: false,
  still: false,
  muted: false,
  gain: 0,
  speed: 1,
  keepPitch: true,
  pitch: 0,
  picture: PLAIN_PICTURE,
  look: PLAIN_LOOK,
  text: null,
  visual: null,
  keys: [],
  transition: 'dissolve',
  enter: { type: 'none', duration: 500_000 as Micros },
  leave: { type: 'none', duration: 500_000 as Micros },
};

/** How much of the file a clip uses. */
export const sourceLength = ({ duration, speed, still }: Pick<Clip, 'duration' | 'speed'> & Partial<Pick<Clip, 'still'>>): number => (still ? 0 : duration * speed);

export const hasSound = <T extends Pick<Clip, 'muted' | 'still' | 'assetId'>>(clip: T): clip is T & { assetId: string } =>
  !clip.muted && !clip.still && clip.assetId !== null;

export const clipEnd = (clip: Clip): Micros => micros(clip.start + clip.duration);

export const timelineDuration = ({ clips }: Pick<Project, 'clips'>): Micros =>
  micros(clips.reduce((end, clip) => Math.max(end, clipEnd(clip)), 0));
