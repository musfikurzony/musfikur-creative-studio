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
  sliceClip,
  sortLane,
  withCrossfades,
  type Lane,
} from './lane';
import { fromBase64, toBase64, type CubeTable } from '../color/cube';
import type { Look } from '../color/look';
import type { Cue } from '../text/subtitles';
import { PLAIN_TEXT, TEXT_PRESETS, type TextPreset, type TextPresetId, type TextStyle } from '../text/text';
import { keyAt, moveKeys, PICTURE_PROPERTIES, placementAt, valueAt, withKey, type Easing, type Key, type KeyProperty } from './keys';
import type { EntranceId, TransitionId } from './motion';
import { INSIDE, sourceTimeAt } from './picture';
import { PLAIN_PICTURE, type Placement } from './placement';
import { clipEnd, hasSound, PLAIN_CLIP, sourceLength, timelineDuration, type Clip, type Track } from './timeline';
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
  luts: Project['luts'];
  /** The kind of track the clips belong on. */
  kind: TrackKind;
}

export const DEFAULT_FADE = micros(1_000_000);
/** How long an image is shown at first. */
export const DEFAULT_STILL = micros(5_000_000);

export const trackLane = (project: Pick<Project, 'clips'>, trackId: string): Clip[] =>
  sortLane(project.clips.filter((clip) => clip.trackId === trackId));

/** Every change to a track's clips ends here, so a locked track cannot be changed by any command. */
export function withLane(project: Project, trackId: string, lane: Lane): Project {
  const track = project.tracks.find((t) => t.id === trackId);
  if (track?.locked) throw new EditError(`“${track.name}” is locked. Unlock it to make changes.`);
  return { ...project, clips: [...project.clips.filter((clip) => clip.trackId !== trackId), ...lane] };
}

export const requireClip = (project: Project, clipId: string): Clip => {
  const clip = project.clips.find((c) => c.id === clipId);
  if (!clip) throw new EditError('This clip is no longer on the timeline.');
  return clip;
};

function ensureTrack(project: Project, kind: TrackKind, trackId?: string): { project: Project; track: Track } {
  const track = findTrack(project, trackId, kind);
  return track ? { project, track } : addTrack(project, kind);
}

export function updateClip(project: Project, clipId: string, change: (clip: Clip, lane: Clip[]) => Clip): Project {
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
  return placeFreely(source, 'audio', { ...PLAIN_CLIP, assetId, start: micros(start), duration, sourceStart: micros(lead) }, findTrack(source, trackId, 'audio'));
}

/** Puts a file at the playhead, over what is there. A picture goes in front of the others, a sound is mixed with them. */
export function placeAt(source: Project, assetId: string, playhead: Micros, trackId: string | undefined, options: { soundOnly: boolean; withSound: boolean }): EditResult {
  const asset = source.assets.find((a) => a.id === assetId);
  if (!asset) throw new EditError('This file is not part of the project.');
  const still = asset.kind === 'image';
  if (!still && !asset.duration) throw new EditError('This file is empty.');
  const duration = still ? DEFAULT_STILL : (asset.duration as Micros);
  const kind = options.soundOnly || asset.kind === 'audio' ? 'audio' : 'video';
  const clip = { ...PLAIN_CLIP, assetId, start: playhead, duration, sourceStart: micros(0), still, muted: kind === 'video' && !options.withSound };
  const tracks = tracksOf(source, kind);
  const chosen = tracks.find((track) => track.id === trackId);
  return kind === 'audio' ? placeFreely(source, kind, clip, chosen, ...tracks) : placeInFront(source, clip, trackId);
}

/** Puts a file where it was dropped: on that track if it fits there, otherwise on another with room or a new one. */
export function dropAt(source: Project, assetId: string, start: number, trackId: string | undefined, options: { soundOnly: boolean; withSound: boolean }): EditResult {
  const time = micros(Math.max(0, start));
  const placed = placeAt(source, assetId, time, trackId, options);
  const clip = placed.project.clips.find((c) => c.id === placed.selectClip);
  const target = source.tracks.find((track) => track.id === trackId);
  // The user chose the track, even if another one covers the picture there.
  if (!clip || !target || target.locked || clip.trackId === target.id || target.kind !== placed.project.tracks.find((t) => t.id === clip.trackId)?.kind) return placed;
  const isFree = !trackLane(source, target.id).some((c) => c.start < clipEnd(clip) && clipEnd(c) > time);
  return isFree ? { ...placeFreely(source, target.kind, clip, target) } : placed;
}

/** Puts a picture on a track where nothing covers it. */
export function placeInFront(source: Project, clip: Omit<Clip, 'id' | 'trackId'>, trackId?: string): EditResult {
  const tracks = tracksOf(source, 'video');
  const chosen = tracks.find((track) => track.id === trackId);
  const taken = tracks.findIndex((track) => trackLane(source, track.id).some((c) => c.start < clip.start + clip.duration && clipEnd(c) > clip.start));
  const open = taken < 0 ? tracks : tracks.slice(0, taken);
  return placeFreely(source, 'video', clip, ...(chosen && open.includes(chosen) ? [chosen] : []), ...open.toReversed());
}

/** Puts a clip on the first of these tracks with room for it, or on a new one. */
export function placeFreely(source: Project, kind: TrackKind, placed: Omit<Clip, 'id' | 'trackId'>, ...candidates: (Track | undefined)[]): EditResult {
  const end = placed.start + placed.duration;
  const free = candidates.find((track) => track && !track.locked && !trackLane(source, track.id).some((clip) => clip.start < end && clipEnd(clip) > placed.start));
  const { project, track } = free ? { project: source, track: free } : addTrack(source, kind);
  const clip: Clip = { ...placed, id: createId(), trackId: track.id };
  return { project: withLane(project, track.id, sortLane([...trackLane(project, track.id), clip])), selectClip: clip.id };
}

/** Moves the sound of a video to an audio track, where it can be edited by itself. The picture stays. */
export function detachSound(source: Project, clipId: string): EditResult {
  const clip = requireClip(source, clipId);
  if (!hasSound(clip)) throw new EditError('This clip has no sound to detach.');
  const silent = updateClip(source, clipId, (c) => ({ ...c, muted: true }));
  return placeFreely(silent, 'audio', clip, ...tracksOf(source, 'audio'));
}

/** A moment within a clip, counted from its start. */
const within = (clip: Clip, playhead: number) => Math.max(0, Math.min(clip.duration - 1, playhead - clip.start));

/**
 * Places a picture. `change` is worked out from the placement as it is saved, which may be newer than what the
 * screen shows. What moves over time is changed at the playhead only.
 */
export const setPicture = (project: Project, clipId: string, change: (before: Placement) => Partial<Placement>, playhead = 0): EditResult => ({
  project: updateClip(project, clipId, (clip) => {
    const time = within(clip, playhead);
    const changed = change(placementAt(clip, time));
    const picture = { ...clip.picture, ...changed };
    let { keys } = clip;
    for (const property of PICTURE_PROPERTIES) {
      const value = changed[property];
      if (value === undefined || valueAt(keys, property, time) === undefined) continue;
      keys = withKey(keys, property, time, value);
      picture[property] = clip.picture[property];
    }
    return { ...clip, keys, picture };
  }),
});

/** Puts the picture back as it was, without any movement. */
export const resetPicture = (project: Project, clipId: string): EditResult => ({
  project: updateClip(project, clipId, (clip) => ({ ...clip, keys: clip.keys.filter((key) => key.property === 'gain'), picture: clip.text ? { ...PLAIN_PICTURE, fit: 'original' } : PLAIN_PICTURE })),
});

const fixedValue = (clip: Clip, property: KeyProperty) => (property === 'gain' ? clip.gain : clip.picture[property]);

/** Sets a keyframe at the playhead, or takes away the one that is there. Without any left, the value stays as it is now. */
export const toggleKey = (project: Project, clipId: string, property: KeyProperty, playhead: number): EditResult => ({
  project: updateClip(project, clipId, (clip) => {
    const time = within(clip, playhead);
    const value = valueAt(clip.keys, property, time) ?? fixedValue(clip, property);
    const old = keyAt(clip.keys, property, time);
    if (!old) return { ...clip, keys: withKey(clip.keys, property, time, value) };
    const keys = clip.keys.filter((key) => key !== old);
    if (keys.some((key) => key.property === property)) return { ...clip, keys };
    return property === 'gain' ? { ...clip, keys, gain: value } : { ...clip, keys, picture: { ...clip.picture, [property]: value } };
  }),
});

/** How the picture goes on from the keyframes at the playhead. */
export const setEasing = (project: Project, clipId: string, playhead: number, easing: Easing): EditResult => ({
  project: updateClip(project, clipId, (clip) => {
    const here = (key: Key) => key.property !== 'gain' && keyAt(clip.keys, key.property, within(clip, playhead)) === key;
    return { ...clip, keys: clip.keys.map((key) => (here(key) ? { ...key, easing } : key)) };
  }),
});

export const setLook = (project: Project, clipId: string, change: (before: Look) => Partial<Look>): EditResult => ({
  project: updateClip(project, clipId, (clip) => ({ ...clip, look: { ...clip.look, ...change(clip.look) } })),
});

/** Gives every clip on the same track the colors of this one. Their blur and green screen stay as they are. */
export function applyLookToTrack(project: Project, clipId: string): EditResult {
  const { look, trackId } = requireClip(project, clipId);
  return {
    project: withLane(project, trackId, trackLane(project, trackId).map((clip) => ({ ...clip, look: { ...look, blur: clip.look.blur, sharpen: clip.look.sharpen, key: clip.look.key } }))),
  };
}

const MAX_LUTS = 20;

/** Adds a color table to the project, unless it is there already, and uses it for a clip. */
export function addLut(source: Project, clipId: string, name: string, { size, colors }: CubeTable): EditResult {
  const data = toBase64(colors);
  const known = source.luts.find((lut) => lut.size === size && lut.data === data);
  if (!known && source.luts.length >= MAX_LUTS) throw new EditError(`A project can have up to ${MAX_LUTS} color files.`);
  const lut = known ?? { id: createId(), name, size, data };
  return setLook(known ? source : { ...source, luts: [...source.luts, lut] }, clipId, () => ({ lut: { id: lut.id, amount: 1 } }));
}

export const lutColors = (lut: Project['luts'][number]): Uint8Array<ArrayBuffer> => fromBase64(lut.data);

/** How a clip replaces the one before it. Clips that only touch are pulled over each other first. */
export function setTransition(source: Project, clipId: string, transition: TransitionId): EditResult {
  const clip = requireClip(source, clipId);
  const lane = trackLane(source, clip.trackId);
  const before = lane[lane.indexOf(clip) - 1];
  if (!before || clipEnd(before) < clip.start) throw new EditError('A transition needs another clip right before this one.');
  const project = clipEnd(before) > clip.start ? source : crossfade(source, { clipId: before.id }).project;
  return { project: updateClip(project, clipId, (c) => ({ ...c, transition })), selectClip: clipId };
}

export const setEntrance = (project: Project, clipId: string, side: 'enter' | 'leave', change: { type?: EntranceId; duration?: number }): EditResult => ({
  project: updateClip(project, clipId, (clip) => ({
    ...clip,
    [side]: { type: change.type ?? clip[side].type, duration: micros(Math.max(0, Math.min(clip.duration, change.duration ?? clip[side].duration))) },
  })),
});

/** Puts a text at the playhead, on a text track with room for it. */
export function addText(source: Project, presetId: TextPresetId, playhead: Micros, trackId?: string): EditResult {
  const preset: TextPreset = TEXT_PRESETS[presetId];
  const whole = preset.wholeProject ? timelineDuration(source) : 0;
  const entrance = (type: EntranceId = 'none') => ({ type, duration: micros(type === 'typewriter' ? 2_000_000 : 500_000) });
  const text: Omit<Clip, 'id' | 'trackId'> = {
    ...PLAIN_CLIP,
    ...{ assetId: null, still: true, start: whole ? micros(0) : playhead, duration: whole ? micros(whole) : DEFAULT_STILL },
    ...{ text: { ...PLAIN_TEXT, ...preset.text }, picture: { ...PLAIN_PICTURE, fit: 'original', ...preset.place } },
    ...{ enter: entrance(preset.enter), leave: entrance(preset.leave) },
  };
  const chosen = source.tracks.find((track) => track.id === trackId && track.kind === 'text');
  return placeFreely(source, 'text', text, chosen, ...tracksOf(source, 'text'));
}

export const setText = (project: Project, clipId: string, change: Partial<TextStyle>): EditResult => ({
  project: updateClip(project, clipId, (clip) => (clip.text ? { ...clip, text: { ...clip.text, ...change } } : clip)),
});

/** Makes every text on the same track look and move like this one. The words stay. */
export function applyTextStyleToTrack(project: Project, clipId: string): EditResult {
  const { text, trackId, picture, enter, leave } = requireClip(project, clipId);
  if (!text) return { project };
  const lane = trackLane(project, trackId).map((clip) => (clip.text ? { ...clip, text: { ...text, content: clip.text.content }, picture, enter, leave } : clip));
  return { project: withLane(project, trackId, lane) };
}

/** Puts subtitles on a new track of their own. Where they overlap, the later one takes over. */
export function addSubtitles(source: Project, cues: readonly Cue[]): EditResult {
  const { project, track } = addTrack(source, 'text');
  const { text, place } = TEXT_PRESETS.subtitle;
  const lane = cues.flatMap((cue, index): Clip[] => {
    const end = Math.min(cue.end, cues[index + 1]?.start ?? Infinity);
    if (end - cue.start < MIN_CLIP_DURATION) return [];
    return [
      {
        ...PLAIN_CLIP,
        ...{ id: createId(), trackId: track.id, assetId: null, still: true, start: micros(cue.start), duration: micros(end - cue.start) },
        ...{ text: { ...PLAIN_TEXT, ...text, content: cue.text.slice(0, 2000) }, picture: { ...PLAIN_PICTURE, fit: 'original', ...place } },
      },
    ];
  });
  const renamed = { ...project, tracks: project.tracks.map((t) => (t === track ? { ...t, name: source.tracks.some((other) => other.name === 'Subtitles') ? t.name : 'Subtitles' } : t)) };
  return { project: withLane(renamed, track.id, lane) };
}

/** The texts of a track, to save as subtitles. */
export const cuesOf = (project: Project, trackId: string): Cue[] =>
  trackLane(project, trackId).flatMap((clip, index, lane) => {
    const text = clip.text?.content.trim();
    return text ? [{ start: clip.start, end: Math.min(clipEnd(clip), lane[index + 1]?.start ?? Infinity), text }] : [];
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
  if (clip.visual) throw new EditError('A visualizer can’t be frozen. Save the picture with the camera button and add it as an image.');
  if (clip.still) throw new EditError('This is already a still picture. Drag its edges to change its length.');
  const frozen: Clip = {
    ...PLAIN_CLIP,
    ...{ id: createId(), trackId: track.id, assetId: clip.assetId, start: micros(0), duration: FREEZE },
    ...{ sourceStart: micros(Math.max(0, sourceTimeAt(clip, time) - INSIDE)), still: true, picture: placementAt(clip, time - clip.start), look: clip.look },
  };
  return { project: withLane(project, track.id, insertClips(lane, time, FREEZE, [frozen])), selectClip: frozen.id };
}

export const setClipMuted = (project: Project, clipId: string, muted: boolean): EditResult => ({
  project: updateClip(project, clipId, (clip) => ({ ...clip, muted })),
});

export const setClipSound = (project: Project, clipId: string, change: Partial<Pick<Clip, 'gain' | 'pitch' | 'keepPitch'>>): EditResult => ({
  project: updateClip(project, clipId, (clip) => ({ ...clip, ...change })),
});

export const MIN_GAIN = -60;
export const MAX_GAIN = 36;
const clampGain = (gain: number) => Math.max(MIN_GAIN, Math.min(MAX_GAIN, Math.round(gain * 100) / 100));

/** Sets the volume of a clip. When it changes over time, only at the playhead. */
export const setGain = (project: Project, clipId: string, gain: number, playhead: number): EditResult => ({
  project: updateClip(project, clipId, (clip) =>
    clip.keys.some((key) => key.property === 'gain') ? { ...clip, keys: withKey(clip.keys, 'gain', within(clip, playhead), clampGain(gain)) } : { ...clip, gain: clampGain(gain) },
  ),
});

/** Makes a whole clip louder or quieter, with its volume points. */
export const shiftGain = (project: Project, clipId: string, by: number): EditResult => ({
  project: updateClip(project, clipId, (clip) => ({
    ...clip,
    gain: clampGain(clip.gain + by),
    keys: clip.keys.map((key) => (key.property === 'gain' ? { ...key, value: clampGain(key.value + by) } : key)),
  })),
});

/** Moves a volume point. It stays between its neighbours. */
export const moveGainKey = (project: Project, clipId: string, time: number, to: { time: number; value: number }): EditResult => ({
  project: updateClip(project, clipId, (clip) => {
    const points = clip.keys.filter((key) => key.property === 'gain');
    const index = points.findIndex((key) => key.time === time);
    const point = points[index];
    if (!point) return clip;
    const gap = 10_000;
    const low = Math.max(0, (points[index - 1]?.time ?? -Infinity) + gap);
    const high = Math.min(clip.duration, (points[index + 1]?.time ?? Infinity) - gap);
    const moved = { ...point, time: micros(Math.max(low, Math.min(high, to.time))), value: clampGain(to.value) };
    return { ...clip, keys: clip.keys.map((key) => (key === point ? moved : key)).sort((a, b) => a.time - b.time) };
  }),
});

export const clearGainKeys = (project: Project, clipId: string): EditResult => ({
  project: updateClip(project, clipId, (clip) => ({ ...clip, keys: clip.keys.filter((key) => key.property !== 'gain') })),
});

const CLOSING_FADE = 2_000_000;
const MAX_REPEATS = 500;

/** Repeats or shortens music so that it ends together with the pictures, and fades it out there. */
export function fillToEnd(project: Project, clipId: string): EditResult {
  const clip = requireClip(project, clipId);
  const seen = new Set(project.tracks.filter((track) => track.kind !== 'audio').map((track) => track.id));
  const end = Math.max(0, ...project.clips.filter((c) => seen.has(c.trackId)).map(clipEnd));
  const lane = trackLane(project, clip.trackId);
  if (seen.has(clip.trackId)) throw new EditError('Only sounds on audio tracks can be repeated.');
  if (end - clip.start < MIN_CLIP_DURATION) throw new EditError('The pictures end before this sound begins.');
  if (lane.at(-1) !== clip) throw new EditError('Other sounds follow on this track. Move this one to a track of its own first.');
  const count = Math.ceil((end - clip.start) / clip.duration);
  if (count > MAX_REPEATS) throw new EditError('This sound is too short to be repeated that often.');
  const pieces = Array.from({ length: count }, (_, index): Clip => {
    const start = clip.start + index * clip.duration;
    const piece = { ...clip, id: index === 0 ? clip.id : createId(), start: micros(start), fadeIn: index === 0 ? clip.fadeIn : micros(0), fadeOut: micros(0) };
    if (index < count - 1) return piece;
    const last = sliceClip(piece, 0, Math.min(clip.duration, end - start));
    return { ...last, fadeOut: micros(Math.min(CLOSING_FADE, last.duration / 2)) };
  }).filter((piece) => piece.duration >= MIN_CLIP_DURATION);
  return { project: withLane(project, clip.trackId, [...lane.slice(0, -1), ...pieces]), selectClip: clipId };
}

/** Plays the same part of the file faster or slower. What follows moves along. */
export function setSpeed(project: Project, clipId: string, speed: number): EditResult {
  const clip = requireClip(project, clipId);
  if (clip.still) throw new EditError('A still picture has no speed. Drag its edges to change its length.');
  const lane = trackLane(project, clip.trackId);
  const duration = micros(sourceLength(clip) / speed);
  if (duration < MIN_CLIP_DURATION) throw new EditError('The clip would become too short.');
  const scale = duration / clip.duration;
  const changed = fitFades({ ...clip, speed, duration, keys: moveKeys(clip.keys, (time) => time * scale), fadeIn: micros(clip.fadeIn * scale), fadeOut: micros(clip.fadeOut * scale) });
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
  if (kindOf(target) !== kindOf(clip.trackId)) throw new EditError('Pictures belong on video tracks, sounds on audio tracks, and text on text tracks.');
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
  const used = new Set(clips.flatMap((clip) => [clip.assetId, clip.visual?.imageId]));
  return {
    length: micros(range.end - range.start),
    clips: clips.map((clip) => ({ ...clip, start: micros(clip.start - range.start) })),
    assets: project.assets.filter((asset) => used.has(asset.id)),
    luts: project.luts.filter((lut) => clips.some((clip) => clip.look.lut?.id === lut.id)),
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
      luts: [...project.luts, ...clipboard.luts.filter((lut) => !project.luts.some((other) => other.id === lut.id))],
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

