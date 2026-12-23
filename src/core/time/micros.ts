/**
 * Timeline time is always an integer number of microseconds.
 *
 * Floating-point seconds drift when clips are split and moved repeatedly.
 * Integers do not. Convert to seconds only at the edge, when calling a browser API.
 */
declare const microsBrand: unique symbol;
export type Micros = number & { readonly [microsBrand]: true };

/** Rational frame rate, so 29.97 fps is stored exactly as 30000/1001. */
export interface FrameRate {
  num: number;
  den: number;
}

export const MICROS_PER_SECOND = 1_000_000;

/** Rounds to the nearest microsecond. Throws on values that cannot be a time. */
export function micros(value: number): Micros {
  const rounded = Math.round(value);
  if (!Number.isSafeInteger(rounded)) throw new RangeError(`Not a valid time in microseconds: ${value}`);
  return rounded as Micros;
}

export const secondsToMicros = (seconds: number): Micros => micros(seconds * MICROS_PER_SECOND);

export const microsToSeconds = (time: Micros): number => time / MICROS_PER_SECOND;

/** Start time of a frame. Always computed from the frame index, never by adding frame durations. */
export function frameToMicros(frame: number, rate: FrameRate): Micros {
  return micros((frame * rate.den * MICROS_PER_SECOND) / rate.num);
}

/** Index of the frame on screen at `time`. Exact inverse of `frameToMicros`. */
export function microsToFrame(time: Micros, rate: FrameRate): number {
  const frame = Math.floor((time * rate.num) / (rate.den * MICROS_PER_SECOND));
  // A frame start that was rounded down to a whole microsecond would otherwise land on the previous frame.
  return frameToMicros(frame + 1, rate) <= time ? frame + 1 : frame;
}
