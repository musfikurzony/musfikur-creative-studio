import { EditError } from '../project/EditError';
import { createId } from '../project/createProject';
import type { Project } from '../project/schema';
import { frameToMicros, micros, microsToFrame, type Micros } from '../time/micros';
import {
  continues,
  cutLane,
  edgeLimits,
  fitFades,
  insertClips,
  isInside,
  isValidLane,
  joinPair,
  MIN_CLIP_DURATION,
  nearestStart,
  removeSpan,
  resizeClip,
  shiftFrom,
  sortLane,
  withCrossfades,
  type Lane,
} from './lane';
import { INSIDE, sourceTimeAt } from './picture';
import type { Placement } from './placement';
import { clipEnd, hasSound, PLAIN_CLIP, sourceLength, type Clip, type Track } from './timeline';
import { addTrack, findTrack, tracksOf, type TrackKind } from './tracks';

/**
 * The editing commands. Each takes a project and returns a changed copy, or throws an error with a
 * message for the user. They know nothing about the screen, saving or undo.
 */

export interface TimeRange {
  start: Micros;
  end: Micros;
}

/** What a command works on: a selected clip, or a stretch of time on a track. */
export type EditTarget = { clipId: string } | { trackId: string; range: TimeRange };

export interface EditResult {
  project: Project;
  /** Clip to select afterwards. Undefined leaves the selection to the caller. */
  selectClip?: string;
  /** Where to put the playhead afterwards. */
  playhead?: Micros;
}

export interface Clipboard {
  length: Micros;
  /** Start times count from the start of the copied stretch. */
  clips: Clip[];
  assets: Project['assets'];
  /** The kind of track the clips belong on. */
  kind: TrackKind;
}

export const DEFAULT_FADE = micros(1_000_000);
/** How long an image is shown at first. */
export const DEFAULT_STILL = micros(5_000_000);

export const trackLane = (project: Pick<Project, 'clips'>, trackId: string): Clip[] =>
  sortLane(project.clips.filter((clip) => clip.trackId === trackId));

/** Every change to a track's clips ends here, so a locked track cannot be changed by any command. */
function withLane(project: Project, trackId: string, lane: Lane): Project {
  const track = project.tracks.find((t) => t.id === trackId);
  if (track?.locked) throw new EditError(`“${track.name}” is locked. Unlock it to make changes.`);
  return { ...project, clips: [...project.clips.filter((clip) => clip.trackId !== trackId), ...lane] };
}

const requireClip = (project: Project, clipId: string): Clip => {
  const clip = project.clips.find((c) => c.id === clipId);
  if (!clip) throw new EditError('This clip is no longer on the timeline.');
  return clip;
};

function ensureTrack(project: Project, kind: TrackKind, trackId?: string): { project: Project; track: Track } {
  const track = findTrack(project, trackId, kind);
  return track ? { project, track } : addTrack(project, kind);
}

function updateClip(project: Project, clipId: string, change: (clip: Clip, lane: Clip[]) => Clip): Project {
  const clip = requireClip(project, clipId);
  const lane = trackLane(project, clip.trackId);
  const changed = change(clip, lane);
  return withLane(project, clip.trackId, sortLane(lane.map((c) => (c === clip ? changed : c))));
}

function append(source: Project, kind: TrackKind, assetId: string, duration: Micros, trackId: string | undefined, change: Partial<Clip>): EditResult {
  const { project, track } = ensureTrack(source, kind, trackId);
  const lane = trackLane(project, track.id);
  const clip: Clip = {
    ...PLAIN_CLIP,
    ...change,
    ...{ id: createId(), trackId: track.id, assetId, duration },
    start: micros(lane.reduce((end, c) => Math.max(end, clipEnd(c)), 0)),
  };
  return { project: withLane(project, track.id, [...lane, clip]), selectClip: clip.id };
}

/** Adds a sound, which can be the sound of a video, after everything else on an audio track. Creates the first track if there is none. */
export function appendAudioClip(source: Project, assetId: string, trackId?: string): EditResult {
  const asset = source.assets.find((a) => a.id === assetId);
  if (!asset || asset.kind === 'image') throw new EditError('Only files with sound in this project can be added here.');
  if (!asset.duration) throw new EditError('This file has no sound in it.');
  return append(source, 'audio', assetId, asset.duration, trackId, {});
}

/** Adds a video with its own sound, or an image, after everything else on a video track. */
export function appendPicture(source: Project, assetId: string, trackId?: string, withSound = true): EditResult {
  const asset = source.assets.find((a) => a.id === assetId);
  if (!asset || asset.kind === 'audio') throw new EditError('Only videos and images in this project can be added here.');
  const still = asset.kind === 'image';
  if (!still && !asset.duration) throw new EditError('This video is empty.');
  return append(source, 'video', assetId, still ? DEFAULT_STILL : (asset.duration as Micros), trackId, { still, muted: !withSound });
}

/**
 * Puts a new recording at `start`, skipping `lead` of the file. It goes on the chosen track if there is room,
 * and otherwise on a new one, so recording never changes what is already there.
 */
export function placeRecording(source: Project, assetId: string, start: number, lead: number, trackId?: string): EditResult {
  const asset = source.assets.find((a) => a.id === assetId);
  const duration = micros((asset?.duration ?? 0) - lead);
  if (duration < MIN_CLIP_DURATION) throw new EditError('The recording is too short.');
  return placeFreely(source, { ...PLAIN_CLIP, assetId, start: micros(start), duration, sourceStart: micros(lead) }, findTrack(source, trackId, 'audio'));
}

/** Puts a sound on the first of these tracks with room for it, or on a new one. */
function placeFreely(source: Project, sound: Omit<Clip, 'id' | 'trackId'>, ...candidates: (Track | undefined)[]): EditResult {
  const end = sound.start + sound.duration;
  const free = candidates.find((track) => track && !track.locked && !trackLane(source, track.id).some((clip) => clip.start < end && clipEnd(clip) > sound.start));
  const { project, track } = free ? { project: source, track: free } : addTrack(source);
  const clip: Clip = { ...sound, id: createId(), trackId: track.id };
  return { project: withLane(project, track.id, sortLane([...trackLane(project, track.id), clip])), selectClip: clip.id };
}

/** Moves the sound of a video to an audio track, where it can be edited by itself. The picture stays. */
export function detachSound(source: Project, clipId: string): EditResult {
  const clip = requireClip(source, clipId);
  if (!hasSound(clip)) throw new EditError('This clip has no sound to detach.');
  const silent = updateClip(source, clipId, (c) => ({ ...c, muted: true }));
  return placeFreely(silent, clip, ...tracksOf(source, 'audio'));
}

/** `change` is worked out from the placement as it is saved, which may be newer than what the screen shows. */
export const setPicture = (project: Project, clipId: string, change: (before: Placement) => Partial<Placement>): EditResult => ({
  project: updateClip(project, clipId, (clip) => ({ ...clip, picture: { ...clip.picture, ...change(clip.picture) } })),
});

/** How long a frozen frame is shown at first. */
const FREEZE = micros(3_000_000);

/** Holds the frame under the playhead for a while. What follows moves along. */
export function freezeFrame(project: Project, playhead: Micros, clipId?: string, trackId?: string): EditResult {
  const { frameRate } = project.settings;
  const time = frameToMicros(microsToFrame(playhead, frameRate), frameRate);
  const under = (clip: Clip) => clip.start <= time && clipEnd(clip) > time;
  const track = findTrack(project, clipId === undefined ? trackId : requireClip(project, clipId).trackId, 'video');
  const lane = track ? trackLane(project, track.id) : [];
  const clip = lane.findLast((c) => under(c) && (clipId === undefined || c.id === clipId)) ?? lane.findLast(under);
  if (!track || !clip) throw new EditError('Put the playhead on a video first.');
  if (clip.still) throw new EditError('This is already a still picture. Drag its edges to change its length.');
  const frozen: Clip = {
    ...PLAIN_CLIP,
    ...{ id: createId(), trackId: track.id, assetId: clip.assetId, start: micros(0), duration: FREEZE },
    ...{ sourceStart: micros(Math.max(0, sourceTimeAt(clip, time) - INSIDE)), still: true, picture: clip.picture },
  };
  return { project: withLane(project, track.id, insertClips(lane, time, FREEZE, [frozen])), selectClip: frozen.id };
}

export const setClipMuted = (project: Project, clipId: string, muted: boolean): EditResult => ({
  project: updateClip(project, clipId, (clip) => ({ ...clip, muted })),
});

export const setClipSound = (project: Project, clipId: string, change: Partial<Pick<Clip, 'gain' | 'pitch' | 'keepPitch'>>): EditResult => ({
  project: updateClip(project, clipId, (clip) => ({ ...clip, ...change })),
});

/** Plays the same part of the file faster or slower. What follows moves along. */
export function setSpeed(project: Project, clipId: string, speed: number): EditResult {
  const clip = requireClip(project, clipId);
  if (clip.still) throw new EditError('A still picture has no speed. Drag its edges to change its length.');
  const lane = trackLane(project, clip.trackId);
  const duration = micros(sourceLength(clip) / speed);
  if (duration < MIN_CLIP_DURATION) throw new EditError('The clip would become too short.');
  const scale = duration / clip.duration;
  const changed = fitFades({ ...clip, speed, duration, fadeIn: micros(clip.fadeIn * scale), fadeOut: micros(clip.fadeOut * scale) });
  const next = lane.map((c) => (c === clip ? changed : c.start > clip.start ? { ...c, start: micros(c.start + duration - clip.duration) } : c));
  if (!isValidLane(next)) throw new EditError('This clip’s crossfades are too long for that speed. Shorten them first.');
  return { project: withLane(project, clip.trackId, next) };
}

/**
 * Moves a clip as close to `start` as its neighbours allow, on its own track or another one.
 * Overlapping one neighbour makes a crossfade.
 */
export function moveClip(project: Project, clipId: string, start: number, trackId?: string): EditResult {
  const clip = requireClip(project, clipId);
  const target = trackId ?? clip.trackId;
  const kindOf = (id: string) => project.tracks.find((track) => track.id === id)?.kind;
  if (kindOf(target) !== kindOf(clip.trackId)) throw new EditError('Pictures belong on video tracks, and sounds on audio tracks.');
  const rest = trackLane(project, clip.trackId).filter((c) => c !== clip);
  const others = target === clip.trackId ? rest : trackLane(project, target);
  const moved = { ...clip, trackId: target, start: nearestStart(others, clip.duration, start) };
  return { project: withLane(withLane(project, clip.trackId, rest), target, sortLane([...others, moved])) };
}

/** Moves one edge of a clip to `time`, revealing or hiding part of the file. */
export function trimClip(project: Project, clipId: string, edge: 'start' | 'end', time: number): EditResult {
  return {
    project: updateClip(project, clipId, (clip, lane) => {
      const asset = project.assets.find((a) => a.id === clip.assetId);
      const { low, high } = edgeLimits(lane, clip, asset?.duration ?? 0)[edge];
      if (low > high) return clip;
      const target = Math.max(low, Math.min(high, micros(time))) - clip.start;
      return edge === 'start' ? resizeClip(clip, target, clip.duration) : resizeClip(clip, 0, target);
    }),
  };
}

/** Sets the length of a fade. The other one gives way when both do not fit. */
export function setFade(project: Project, clipId: string, side: 'fadeIn' | 'fadeOut', length: number): EditResult {
  return {
    project: updateClip(project, clipId, (clip) => {
      const wanted = micros(Math.max(0, Math.min(clip.duration, length)));
      const other = side === 'fadeIn' ? 'fadeOut' : 'fadeIn';
      return { ...clip, [side]: wanted, [other]: micros(Math.min(clip[other], clip.duration - wanted)) };
    }),
  };
}

export function split(project: Project, target: EditTarget | undefined, playhead: number, trackId?: string): EditResult {
  if (target && 'range' in target) {
    const { range } = target;
    const lane = trackLane(project, target.trackId);
    const next = cutLane(cutLane(lane, range.start), range.end);
    if (next.length === lane.length) throw new EditError('The selection already starts and ends between clips.');
    return { project: withLane(project, target.trackId, next) };
  }
  const track = target ? requireClip(project, target.clipId).trackId : findTrack(project, trackId)?.id;
  const lane = track ? trackLane(project, track) : [];
  if (!track || !lane.some((clip) => clip.start < playhead && clipEnd(clip) > playhead)) {
    throw new EditError('Put the playhead inside a clip first.');
  }
  const next = cutLane(lane, playhead);
  const after = next.find((clip) => clip.start === playhead);
  return { project: withLane(project, track, next), ...(after && { selectClip: after.id }) };
}

export function copy(project: Project, target: EditTarget): Clipboard {
  const trackId = 'range' in target ? target.trackId : requireClip(project, target.clipId).trackId;
  let clips: Clip[];
  let range: TimeRange;
  if ('range' in target) {
    range = target.range;
    clips = cutLane(cutLane(trackLane(project, target.trackId), range.start), range.end).filter((clip) =>
      isInside(clip, range.start, range.end),
    );
    if (clips.length === 0) throw new EditError('There is nothing in the selection.');
  } else {
    const clip = requireClip(project, target.clipId);
    clips = [clip];
    range = { start: clip.start, end: clipEnd(clip) };
  }
  const used = new Set(clips.map((clip) => clip.assetId));
  return {
    length: micros(range.end - range.start),
    clips: clips.map((clip) => ({ ...clip, start: micros(clip.start - range.start) })),
    assets: project.assets.filter((asset) => used.has(asset.id)),
    kind: project.tracks.find((track) => track.id === trackId)?.kind ?? 'audio',
  };
}

/** Removes the target and moves what follows up against what came before. */
export function remove(project: Project, target: EditTarget): EditResult {
  if ('range' in target) {
    const { trackId, range } = target;
    return {
      project: withLane(project, trackId, removeSpan(trackLane(project, trackId), range.start, range.end, true)),
      playhead: range.start,
    };
  }
  const clip = requireClip(project, target.clipId);
  const lane = trackLane(project, clip.trackId);
  const index = lane.indexOf(clip);
  // Close exactly the part no neighbour shares, so former crossfades end up touching.
  const from = Math.max(clip.start, lane[index - 1] ? clipEnd(lane[index - 1] as Clip) : 0);
  const to = Math.min(clipEnd(clip), lane[index + 1]?.start ?? Infinity);
  const rest = lane.filter((c) => c !== clip);
  return { project: withLane(project, clip.trackId, shiftFrom(rest, lane[index + 1]?.start ?? Infinity, from - to)) };
}

/** Removes the sound but not the time it took. */
export function silence(project: Project, target: EditTarget): EditResult {
  if ('range' in target) {
    const { trackId, range } = target;
    return { project: withLane(project, trackId, removeSpan(trackLane(project, trackId), range.start, range.end, false)) };
  }
  const clip = requireClip(project, target.clipId);
  return { project: withLane(project, clip.trackId, trackLane(project, clip.trackId).filter((c) => c !== clip)) };
}

/** Inserts at `time` and moves what follows out of the way. A selected range is replaced. */
export function paste(source: Project, clipboard: Clipboard, time: number, replace?: TimeRange, trackId?: string): EditResult {
  const { project, track } = ensureTrack(source, clipboard.kind, trackId);
  let lane: Lane = trackLane(project, track.id);
  if (replace) lane = removeSpan(lane, replace.start, replace.end, true);
  const at = micros(replace?.start ?? time);
  const clips = clipboard.clips.map((clip) => ({ ...clip, id: createId(), trackId: track.id }));
  const present = new Set(project.assets.map((asset) => asset.id));
  const [only] = clips;
  return {
    project: {
      ...withLane(project, track.id, insertClips(lane, at, clipboard.length, clips)),
      assets: [...project.assets, ...clipboard.assets.filter((asset) => !present.has(asset.id))],
    },
    ...(only && clips.length === 1 && { selectClip: only.id }),
    playhead: micros(at + clipboard.length),
  };
}

/** Puts a copy right after the original. */
export function duplicate(project: Project, target: EditTarget): EditResult {
  if ('range' in target) return paste(project, copy(project, target), target.range.end, undefined, target.trackId);
  const clip = requireClip(project, target.clipId);
  return paste(project, copy(project, target), clipEnd(clip), undefined, clip.trackId);
}

/** Keeps the selected stretch of each clip it touches and removes the rest of those clips. */
export function trimToRange(project: Project, { trackId, range }: { trackId: string; range: TimeRange }): EditResult {
  const lane = trackLane(project, trackId);
  const touched = (clip: Clip) => clip.start < range.end && clipEnd(clip) > range.start;
  if (!lane.some(touched)) throw new EditError('There is nothing in the selection.');
  const untouched = lane.filter((clip) => !touched(clip));
  const kept = cutLane(cutLane(lane.filter(touched), range.start), range.end).filter((clip) => isInside(clip, range.start, range.end));
  return { project: withLane(project, trackId, sortLane([...untouched, ...kept])) };
}

export function reverse(project: Project, target: EditTarget): EditResult {
  if (!('range' in target)) {
    return { project: updateClip(project, target.clipId, (clip) => ({ ...clip, reversed: !clip.reversed })) };
  }
  const { trackId, range } = target;
  const lane = cutLane(cutLane(trackLane(project, trackId), range.start), range.end);
  if (!lane.some((clip) => isInside(clip, range.start, range.end))) throw new EditError('There is nothing in the selection.');
  const next = lane.map((clip) =>
    isInside(clip, range.start, range.end)
      ? {
          ...clip,
          start: micros(range.start + range.end - clipEnd(clip)),
          reversed: !clip.reversed,
          fadeIn: clip.fadeOut,
          fadeOut: clip.fadeIn,
        }
      : clip,
  );
  return { project: withLane(project, trackId, sortLane(next)) };
}

/** Fades a clip over the default length, or over the selected stretch. */
export function fade(project: Project, target: EditTarget, side: 'fadeIn' | 'fadeOut'): EditResult {
  if (!('range' in target)) {
    const clip = requireClip(project, target.clipId);
    return { ...setFade(project, clip.id, side, Math.min(DEFAULT_FADE, clip.duration)), selectClip: clip.id };
  }
  const { trackId, range } = target;
  const isIn = side === 'fadeIn';
  const lane = cutLane(trackLane(project, trackId), isIn ? range.start : range.end);
  const clip = isIn
    ? lane.find((c) => c.start >= range.start && c.start < range.end)
    : lane.findLast((c) => clipEnd(c) <= range.end && clipEnd(c) > range.start);
  if (!clip) throw new EditError('There is nothing in the selection.');
  const length = isIn ? range.end - clip.start : clipEnd(clip) - range.start;
  return setFade(withLane(project, trackId, lane), clip.id, side, length);
}

/** Pulls the later of two clips over the end of the earlier one. */
export function crossfade(project: Project, target: EditTarget): EditResult {
  const trackId = 'range' in target ? target.trackId : requireClip(project, target.clipId).trackId;
  const lane = trackLane(project, trackId);
  let second: number;
  if ('range' in target) {
    second = lane.findIndex((clip, index) => index > 0 && clip.start >= target.range.start && clip.start <= target.range.end);
  } else {
    const index = lane.findIndex((clip) => clip.id === target.clipId);
    second = index + 1 < lane.length ? index + 1 : index;
  }
  const [before, after] = [lane[second - 1], lane[second]];
  if (!before || !after) throw new EditError('A crossfade needs two clips next to each other.');
  if (clipEnd(before) > after.start) throw new EditError('These clips already crossfade. Drag one of them to change its length.');
  // At most half of each clip, and never into a crossfade at its other end.
  const beforeFree = clipEnd(before) - Math.max(before.start, lane[second - 2] ? clipEnd(lane[second - 2] as Clip) : 0);
  const afterFree = Math.min(clipEnd(after), lane[second + 1]?.start ?? Infinity) - after.start;
  const length = Math.floor(Math.min(DEFAULT_FADE, before.duration / 2, after.duration / 2, beforeFree, afterFree));
  if (length < MIN_CLIP_DURATION) throw new EditError('These clips are too short to crossfade.');
  return { project: withLane(project, trackId, shiftFrom(lane, after.start, clipEnd(before) - length - after.start)) };
}

/** Turns pieces that were split apart back into one clip. */
export function join(project: Project, target: EditTarget): EditResult {
  const trackId = 'range' in target ? target.trackId : requireClip(project, target.clipId).trackId;
  const included = (clip: Clip) =>
    'range' in target ? clip.start < target.range.end && clipEnd(clip) > target.range.start : true;
  const lane = trackLane(project, trackId);
  const next: Clip[] = [];
  let selected: string | undefined;
  for (const clip of lane) {
    const last = next.at(-1);
    const isTarget = 'range' in target || clip.id === target.clipId || last?.id === target.clipId || last?.id === selected;
    if (last && isTarget && included(last) && included(clip) && continues(last, clip)) {
      next[next.length - 1] = joinPair(last, clip);
      selected = last.id;
    } else next.push(clip);
  }
  if (!selected) throw new EditError('Only touching pieces of the same recording can be joined.');
  return { project: withLane(project, trackId, next), selectClip: selected };
}

/** Clips as they sound, with crossfades worked out. This is what playback and drawing use. */
export const audibleClips = (project: Pick<Project, 'clips' | 'tracks'>): Clip[] =>
  project.tracks.flatMap((track) => withCrossfades(trackLane(project, track.id)));

