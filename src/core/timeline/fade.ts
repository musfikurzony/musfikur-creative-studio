import type { Clip } from './timeline';

/** An equal-power curve: two clips crossfading stay equally loud all the way through. */
const curve = (progress: number) => Math.sin((Math.max(0, Math.min(1, progress)) * Math.PI) / 2);

/** How loud a clip is, 0 to 1, at a time measured from its start. Used for sound and for drawing. */
export function fadeGain({ duration, fadeIn, fadeOut }: Pick<Clip, 'duration' | 'fadeIn' | 'fadeOut'>, time: number): number {
  let gain = 1;
  if (time < fadeIn) gain = curve(time / fadeIn);
  if (duration - time < fadeOut) gain *= curve((duration - time) / fadeOut);
  return gain;
}
