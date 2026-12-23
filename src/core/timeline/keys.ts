import { micros, type Micros } from '../time/micros';
import type { Placement } from './placement';

/** What can change over time within a clip. The first five move the picture. */
export const KEY_PROPERTIES = ['x', 'y', 'scale', 'angle', 'opacity', 'gain'] as const;
export type KeyProperty = (typeof KEY_PROPERTIES)[number];
export const PICTURE_PROPERTIES = ['x', 'y', 'scale', 'angle', 'opacity'] as const satisfies readonly KeyProperty[];
export type PictureProperty = (typeof PICTURE_PROPERTIES)[number];

export const EASINGS = ['smooth', 'linear', 'hold'] as const;
export type Easing = (typeof EASINGS)[number];

/** A keyframe: the value of a property at one moment. */
export interface Key {
  property: KeyProperty;
  /** From the start of the clip. Cutting a clip leaves keys outside of it, so that the movement in what is left stays the same. */
  time: Micros;
  value: number;
  /** How it goes on to the next key. */
  easing: Easing;
}

/** Keys closer than this are the same one. Shorter than a frame at 60 frames per second. */
const SAME = 8_000;

export const keysOf = (keys: readonly Key[], property: KeyProperty): Key[] => keys.filter((key) => key.property === property);

export const keyAt = (keys: readonly Key[], property: KeyProperty, time: number): Key | undefined =>
  keysOf(keys, property).find((key) => Math.abs(key.time - time) < SAME);

const EASE: Record<Easing, (progress: number) => number> = {
  smooth: (p) => p * p * (3 - 2 * p),
  linear: (p) => p,
  hold: () => 0,
};

/** The value at a moment, or undefined when the property does not change over time. */
export function valueAt(keys: readonly Key[], property: KeyProperty, time: number): number | undefined {
  let before: Key | undefined;
  for (const key of keys) {
    if (key.property !== property) continue;
    if (key.time > time) {
      if (!before) return key.value;
      return before.value + (key.value - before.value) * EASE[before.easing]((time - before.time) / (key.time - before.time));
    }
    before = key;
  }
  return before?.value;
}

/** Like valueAt, for reading thousands of moments in a row. Fastest when they are in order. */
export function curveOf(keys: readonly Key[], property: KeyProperty): ((time: number) => number) | undefined {
  const own = keysOf(keys, property);
  if (own.length === 0) return undefined;
  let next = 0;
  return (time) => {
    while (next > 0 && (own[next - 1] as Key).time > time) next -= 1;
    while (next < own.length && (own[next] as Key).time <= time) next += 1;
    const [before, after] = [own[next - 1], own[next]];
    if (!before || !after) return ((before ?? after) as Key).value;
    return before.value + (after.value - before.value) * EASE[before.easing]((time - before.time) / (after.time - before.time));
  };
}

/** Sets the value at a moment, in place of a key that is already there. Keys stay in order of time. */
export function withKey(keys: readonly Key[], property: KeyProperty, time: number, value: number, easing?: Easing): Key[] {
  const old = keyAt(keys, property, time);
  const key: Key = { property, time: old?.time ?? micros(time), value, easing: easing ?? old?.easing ?? 'smooth' };
  return [...keys.filter((k) => k !== old), key].sort((a, b) => a.time - b.time);
}

export const moveKeys = (keys: readonly Key[], change: (time: number) => number): Key[] => keys.map((key) => ({ ...key, time: micros(change(key.time)) }));

/** Where the picture is at a moment, counted from the start of the clip. */
export function placementAt(clip: { picture: Placement; keys: readonly Key[] }, time: number): Placement {
  if (!clip.keys.some((key) => key.property !== 'gain')) return clip.picture;
  const picture = { ...clip.picture };
  for (const property of PICTURE_PROPERTIES) picture[property] = valueAt(clip.keys, property, time) ?? picture[property];
  return picture;
}
