import type { Project } from '../project/schema';
import { micros } from '../time/micros';
import { trackLane } from './edit';
import { clipEnd, sourceLength, type Clip } from './timeline';
import { tracksOf } from './tracks';

/** A clip as it is seen at one moment. */
export interface Layer {
  clip: Clip;
  /** 0 to 1. Below 1 while it appears over the clip before it. */
  opacity: number;
}

/** What is seen at a moment, from back to front. Overlapping neighbours dissolve, just as their sounds crossfade. */
export function layersAt(project: Pick<Project, 'clips' | 'tracks'>, time: number): Layer[] {
  return tracksOf(project, 'video')
    .filter((track) => !track.hidden)
    .reverse()
    .flatMap((track) => {
      const present = trackLane(project, track.id).filter((clip) => clip.start <= time && clipEnd(clip) > time);
      const [first, second] = present;
      return present.map((clip) => ({
        clip,
        opacity: clip === second && first ? (time - clip.start) / (clipEnd(first) - clip.start) : 1,
      }));
    });
}

/** Frame times are rounded, in files as well as here. Asking for a moment slightly inside a frame always gives that frame. */
const INSIDE = 1000;

/** The moment of the file that is seen at `time` on the timeline, in microseconds. */
export function sourceTimeAt(clip: Pick<Clip, 'start' | 'duration' | 'sourceStart' | 'speed' | 'reversed' | 'still'>, time: number): number {
  if (clip.still) return clip.sourceStart + INSIDE;
  const offset = Math.max(0, Math.min(clip.duration, time - clip.start)) * clip.speed;
  const inside = Math.min(INSIDE, sourceLength(clip) / 2);
  return micros(clip.reversed ? clip.sourceStart + sourceLength(clip) - offset - inside : clip.sourceStart + offset + inside);
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The largest box of the picture's shape that fits the canvas, in the middle. */
export function containBox(canvas: { width: number; height: number }, picture: { width: number; height: number }): Box {
  const scale = Math.min(canvas.width / picture.width, canvas.height / picture.height);
  const [width, height] = [picture.width * scale, picture.height * scale];
  return { x: (canvas.width - width) / 2, y: (canvas.height - height) / 2, width, height };
}
