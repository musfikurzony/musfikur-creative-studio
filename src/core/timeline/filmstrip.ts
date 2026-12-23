import { sourceTimeAt } from './picture';
import type { Clip } from './timeline';

/** Steps in seconds. The same few pictures are used at every zoom in between, so zooming does not make them all again. */
const STEPS = [0.1, 0.25, 0.5, 1, 2, 5, 10, 30, 60, 300, 600, 1800];

export interface Slot {
  /** In pixels from the start of the clip. */
  x: number;
  /** Which moment of the file to show, in microseconds. */
  time: number;
}

/** Divides the visible part of a clip into pictures of `slotWidth` pixels. */
export function filmstripSlots(clip: Clip, zoom: number, slotWidth: number, from: number, to: number): Slot[] {
  const slotSeconds = (slotWidth / zoom) * clip.speed;
  const step = (STEPS.findLast((s) => s <= slotSeconds) ?? 0.1) * 1e6;
  const slots: Slot[] = [];
  for (let index = Math.floor(from / slotWidth); index * slotWidth < to; index++) {
    const x = index * slotWidth;
    const time = sourceTimeAt(clip, clip.start + (x / zoom) * 1e6);
    // Never a picture from before the cut.
    slots.push({ x, time: clip.still ? clip.sourceStart : Math.max(clip.sourceStart, Math.floor(time / step) * step) });
  }
  return slots;
}
