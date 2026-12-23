import { EditError } from '../project/EditError';
import type { Project } from '../project/schema';
import type { Key } from '../timeline/keys';
import { requireClip, updateClip, type EditResult } from '../timeline/edit';
import { geometryOf, PLAIN_PICTURE, type Size } from '../timeline/placement';
import { micros } from '../time/micros';
import { timelineTimeOf } from './scenes';

/** Where the middle of what matters is, as a part of the picture's width and height. */
export interface Sighting {
  /** A moment of the file, in microseconds. */
  time: number;
  x: number;
  y: number;
}

/** How far it may go from the middle before the picture follows, as a part of the canvas. Following every step would make people seasick. */
const LOOSE = 0.1;
const MOVE = 900_000;

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] as number;

function follow(sightings: readonly { time: number; value: number }[], property: 'x' | 'y', limit: number, end: number): Key[] {
  if (limit < 0.001) return [];
  const steady = sightings.map(({ time }, i) => ({ time, value: Math.max(-limit, Math.min(limit, median(sightings.slice(Math.max(0, i - 2), i + 3).map(({ value }) => value)))) }));
  const first = steady[0];
  if (!first) return [];
  const keys: Key[] = [{ property, time: micros(0), value: first.value, easing: 'smooth' }];
  let [value, free] = [first.value, 0];
  for (const { time, value: wanted } of steady) {
    if (Math.abs(wanted - value) < LOOSE || time < free) continue;
    // It starts a little before the limit is reached, like someone who holds the camera would.
    const start = Math.max(free + 10_000, time - MOVE / 2);
    if (start + MOVE > end) break;
    keys.push({ property, time: micros(start), value, easing: 'smooth' }, { property, time: micros(start + MOVE), value: wanted, easing: 'smooth' });
    value = wanted;
    free = start + MOVE;
  }
  return keys.map((key) => ({ ...key, value: Math.round(key.value * 10_000) / 10_000 }));
}

/** Fills the canvas with a video and moves it so that what was seen stays in view. */
export function reframe(project: Project, clipId: string, size: Size, sightings: readonly Sighting[]): EditResult {
  const clip = requireClip(project, clipId);
  if (sightings.length === 0) throw new EditError('Nothing to follow was found in this clip.');
  const { canvas } = project.settings;
  const picture = { ...PLAIN_PICTURE, fit: 'cover' as const, turns: clip.picture.turns, flipX: clip.picture.flipX, flipY: clip.picture.flipY, opacity: clip.picture.opacity };
  if (picture.turns !== 0) throw new EditError('Reframing doesn’t work on a turned picture yet.');
  const { width, height } = geometryOf(canvas, size, picture);
  const [wide, high] = [width / canvas.width, height / canvas.height];
  const seen = sightings.map((sighting) => ({ ...sighting, time: Math.round(timelineTimeOf(clip, sighting.time) - clip.start) })).sort((a, b) => a.time - b.time);
  const along = (property: 'x' | 'y', scale: number, flip: boolean) =>
    follow(seen.map((sighting) => ({ time: sighting.time, value: (0.5 - sighting[property]) * (flip ? -1 : 1) * scale })), property, (scale - 1) / 2, clip.duration);
  const keys = [...along('x', wide, picture.flipX), ...along('y', high, picture.flipY)];
  if (keys.length === 0) throw new EditError('The video already has the shape of the project, so there is nothing to move.');
  // A single position needs no keyframes.
  const still = (property: 'x' | 'y') => keys.filter((key) => key.property === property).length === 1;
  for (const property of ['x', 'y'] as const) if (still(property)) picture[property] = keys.find((key) => key.property === property)?.value ?? 0;
  const moving = keys.filter(({ property }) => property === 'gain' || !still(property as 'x' | 'y'));
  return {
    project: updateClip(project, clipId, (c) => ({ ...c, picture, keys: [...c.keys.filter((key) => key.property === 'gain'), ...moving].sort((a, b) => a.time - b.time) })),
    selectClip: clipId,
  };
}
