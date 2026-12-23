import type { Project } from '../project/schema';
import { micros } from '../time/micros';
import { trackLane } from './edit';
import { placementAt } from './keys';
import { entranceMotion, STILL, transitionMotion, type Motion } from './motion';
import type { Placement } from './placement';
import { clipEnd, sourceLength, type Clip } from './timeline';
import { tracksOf } from './tracks';

/** A clip as it is seen at one moment. */
export interface Layer {
  clip: Clip;
  /** Where the picture is now, with its movement worked out. */
  picture: Placement;
  motion: Motion;
  /** Whether the motion is that of a transition, which covers the canvas, or belongs to the picture alone. */
  isTransition: boolean;
  /** How much of a text is written, from 0 to 1. */
  written: number;
}

function layerOf(clip: Clip, lane: readonly Clip[], time: number): Layer {
  const index = lane.indexOf(clip);
  const [before, after] = [lane[index - 1], lane[index + 1]];
  const at = time - clip.start;
  const layer: Layer = { clip, picture: placementAt(clip, at), motion: STILL, isTransition: false, written: 1 };
  const overlapsBefore = before && clipEnd(before) > clip.start;
  if (overlapsBefore && time < clipEnd(before)) {
    return { ...layer, isTransition: true, motion: transitionMotion(clip.transition, at / (clipEnd(before) - clip.start), 'to') };
  }
  if (after && after.start <= time) {
    return { ...layer, isTransition: true, motion: transitionMotion(after.transition, (time - after.start) / (clipEnd(clip) - after.start), 'from') };
  }
  // An entrance and an exit that do not both fit share the clip.
  const [enter, leave] = [Math.min(clip.enter.duration, clip.duration), Math.min(clip.leave.duration, clip.duration)];
  if (!overlapsBefore && clip.enter.type !== 'none' && at < enter) {
    const shown = at / enter;
    return clip.enter.type === 'typewriter' ? { ...layer, written: shown } : { ...layer, motion: entranceMotion(clip.enter.type, shown, false) };
  }
  const left = clip.duration - at;
  if (!(after && after.start < clipEnd(clip)) && clip.leave.type !== 'none' && left < leave) {
    const shown = left / leave;
    return clip.leave.type === 'typewriter' ? { ...layer, written: shown } : { ...layer, motion: entranceMotion(clip.leave.type, shown, true) };
  }
  return layer;
}

const lanes = new WeakMap<Project['clips'], Map<string, readonly Clip[]>>();

/** Sorted once for each version of the timeline, not for every frame. */
function laneOf(project: Pick<Project, 'clips' | 'tracks'>, trackId: string): readonly Clip[] {
  let known = lanes.get(project.clips);
  if (!known) lanes.set(project.clips, (known = new Map()));
  let lane = known.get(trackId);
  if (!lane) known.set(trackId, (lane = trackLane(project, trackId)));
  return lane;
}

/** What is seen at a moment, from back to front. Text is always in front. Where neighbours overlap there is a transition, and their sounds crossfade. */
export function layersAt(project: Pick<Project, 'clips' | 'tracks'>, time: number): Layer[] {
  return [...tracksOf(project, 'text'), ...tracksOf(project, 'video')]
    .filter((track) => !track.hidden)
    .reverse()
    .flatMap((track) => {
      const lane = laneOf(project, track.id);
      return lane.filter((clip) => clip.start <= time && clipEnd(clip) > time).map((clip) => layerOf(clip, lane, time));
    });
}

/** Frame times are rounded, in files as well as here. Asking for a moment slightly inside a frame always gives that frame. */
export const INSIDE = 1000;

/** The moment of the file that is seen at `time` on the timeline, in microseconds. */
export function sourceTimeAt(clip: Pick<Clip, 'start' | 'duration' | 'sourceStart' | 'speed' | 'reversed' | 'still'>, time: number): number {
  if (clip.still) return clip.sourceStart + INSIDE;
  const offset = Math.max(0, Math.min(clip.duration, time - clip.start)) * clip.speed;
  const inside = Math.min(INSIDE, sourceLength(clip) / 2);
  return micros(clip.reversed ? clip.sourceStart + sourceLength(clip) - offset - inside : clip.sourceStart + offset + inside);
}

/** Whether anything would ever be seen. */
export const hasPictures = ({ clips, tracks }: Pick<Project, 'clips' | 'tracks'>): boolean =>
  tracks.some((track) => track.kind !== 'audio' && !track.hidden && clips.some((clip) => clip.trackId === track.id));
