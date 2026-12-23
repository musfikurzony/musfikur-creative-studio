import { EditError } from '../project/EditError';
import { createId } from '../project/createProject';
import type { Project } from '../project/schema';
import { micros } from '../time/micros';
import { DEFAULT_STILL, placeFreely, placeInFront, requireClip, trackLane, updateClip, withLane, type EditResult } from '../timeline/edit';
import { isValidLane, MIN_CLIP_DURATION, sortLane } from '../timeline/lane';
import { PLAIN_PICTURE } from '../timeline/placement';
import { PLAIN_CLIP, timelineDuration, type Clip } from '../timeline/timeline';
import { addTrack, tracksOf } from '../timeline/tracks';
import type { VisualPreset } from './presets';
import { PLAIN_VISUAL, type VisualSettings } from './settings';

/** Until there is something on the timeline. */
const FIRST_LENGTH = micros(30_000_000);
const MAX_REPEATS = 500;

const wholeLength = (project: Project) => timelineDuration(project) || FIRST_LENGTH;

/** Puts a picture behind all others, on a track of its own unless the last one is free. */
function placeBehind(source: Project, clip: Omit<Clip, 'id' | 'trackId'>): EditResult {
  const last = tracksOf(source, 'video').at(-1);
  if (last && !last.locked && trackLane(source, last.id).length === 0) return placeFreely(source, 'video', clip, last);
  const { project, track } = addTrack(source, 'video', true);
  return placeFreely(project, 'video', clip, track);
}

/** Adds a visualizer for the whole project. */
export function addVisual(project: Project, { settings, behind }: VisualPreset): EditResult {
  const clip = { ...PLAIN_CLIP, assetId: null, still: true, start: micros(0), duration: wholeLength(project), visual: { ...PLAIN_VISUAL, ...settings } };
  return behind ? placeBehind(project, clip) : placeInFront(project, clip);
}

export const setVisual = (project: Project, clipId: string, change: (before: VisualSettings) => Partial<VisualSettings>): EditResult => ({
  project: updateClip(project, clipId, (clip) => (clip.visual ? { ...clip, visual: { ...clip.visual, ...change(clip.visual) } } : clip)),
});

/** Gives a visualizer another design. What it listens to, its image and its words stay. */
export const restyleVisual = (project: Project, clipId: string, { settings }: VisualPreset): EditResult =>
  setVisual(project, clipId, ({ source, imageId, words, lines }) => ({ ...PLAIN_VISUAL, ...settings, source, imageId, words, lines }));

/** Makes a visualizer as long as everything else in the project. */
export function fitToProject(project: Project, clipId: string): EditResult {
  const clip = requireClip(project, clipId);
  const others = trackLane(project, clip.trackId).filter((other) => other !== clip);
  const end = timelineDuration({ clips: project.clips.filter((other) => other !== clip) });
  if (end < MIN_CLIP_DURATION) throw new EditError('Add a song to the timeline first.');
  const changed: Clip = {
    ...clip,
    start: micros(0),
    duration: end,
    keys: clip.keys.map((key) => ({ ...key, time: micros(key.time + clip.start) })),
    visual: clip.visual && { ...clip.visual, lines: clip.visual.lines.map((line) => ({ ...line, time: line.time + clip.start })) },
  };
  const lane = sortLane([...others, changed]);
  if (!isValidLane(lane) || others.length > 0) throw new EditError('Other clips are on this track. Move this one to a track of its own first.');
  return { project: withLane(project, clip.trackId, lane) };
}

/** Puts an image or a silent video behind everything, for the whole project. A short video is repeated. */
export function setBackground(source: Project, assetId: string): EditResult {
  const asset = source.assets.find(({ id }) => id === assetId);
  if (!asset || asset.kind === 'audio') throw new EditError('Choose an image or a video.');
  const still = asset.kind === 'image';
  const whole = timelineDuration(source) || (still ? FIRST_LENGTH : (asset.duration ?? 0));
  const length = still ? whole : (asset.duration ?? 0);
  if (length < MIN_CLIP_DURATION) throw new EditError('This video is empty.');
  const count = Math.ceil(whole / length);
  if (count > MAX_REPEATS) throw new EditError('This video is too short to be repeated that often.');
  const plain = { ...PLAIN_CLIP, assetId, still, muted: true, picture: { ...PLAIN_PICTURE, fit: 'cover' as const } };
  const { project, selectClip } = placeBehind(source, { ...plain, start: micros(0), duration: micros(Math.min(length, whole)) });
  const first = project.clips.find((clip) => clip.id === selectClip);
  if (!first) return { project };
  const more = Array.from({ length: count - 1 }, (_, index): Clip => {
    const start = (index + 1) * length;
    return { ...first, id: createId(), start: micros(start), duration: micros(Math.min(length, whole - start)) };
  }).filter((clip) => clip.duration >= MIN_CLIP_DURATION);
  return { project: withLane(project, first.trackId, [first, ...more]), selectClip: first.id };
}

/** Puts an image small in a corner, in front of the other pictures. */
export function addLogo(project: Project, assetId: string): EditResult {
  if (project.assets.find(({ id }) => id === assetId)?.kind !== 'image') throw new EditError('Choose an image.');
  const duration = timelineDuration(project) || DEFAULT_STILL;
  return placeInFront(project, { ...PLAIN_CLIP, assetId, still: true, start: micros(0), duration, picture: { ...PLAIN_PICTURE, scale: 0.16, x: 0.4, y: -0.38 } });
}
