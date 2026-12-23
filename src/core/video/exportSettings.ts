import { micros, microsToFrame, type FrameRate } from '../time/micros';

export const VIDEO_CONTAINERS = ['mp4', 'webm'] as const;
export type VideoContainer = (typeof VIDEO_CONTAINERS)[number];
export const VIDEO_QUALITIES = ['small', 'standard', 'high'] as const;
export type VideoQuality = (typeof VIDEO_QUALITIES)[number];

interface Size {
  width: number;
  height: number;
}

export interface VideoExportSettings {
  container: VideoContainer;
  /** Null means "same as the project canvas". */
  resolution: Size | null;
  quality: VideoQuality;
}

/** Megabits per second for 1920 × 1080 at 30 frames per second. */
const MEGABITS: Record<VideoQuality, number> = { small: 4, standard: 8, high: 16 };
const SOUND_KBPS: Record<VideoQuality, number> = { small: 128, standard: 192, high: 256 };
/** The shorter side, as sizes are usually named. */
const SIDES = [2160, 1440, 1080, 720, 480] as const;
const MAX_LONG_SIDE = 3840;

const even = (value: number) => Math.max(2, Math.round(value / 2) * 2);

/** Usual sizes in the shape of the canvas. The first is the canvas itself. */
export function videoSizes(canvas: Size): Size[] {
  const short = Math.min(canvas.width, canvas.height);
  const others = SIDES.filter((side) => side !== short)
    .map((side) => ({ width: even((canvas.width * side) / short), height: even((canvas.height * side) / short) }))
    .filter(({ width, height }) => Math.max(width, height) <= MAX_LONG_SIDE);
  return [{ width: canvas.width, height: canvas.height }, ...others];
}

export function sizeName({ width, height }: Size): string {
  const short = Math.min(width, height);
  return `${width} × ${height}${short === 2160 ? ' (4K)' : SIDES.includes(short as 1080) ? ` (${short}p)` : ''}`;
}

/** Bits per second. Twice the frames need about one and a half times as much, because they look alike. */
export function videoBitrate({ width, height }: Size, { num, den }: FrameRate, quality: VideoQuality): number {
  const share = ((width * height) / (1920 * 1080)) * (num / den / 30) ** 0.585;
  return Math.round(MEGABITS[quality] * 1e6 * share);
}

export const soundBitrate = (quality: VideoQuality): number => SOUND_KBPS[quality] * 1000;

/** Bytes, for showing before the export. Calm pictures need less. */
export const estimateVideoSize = (size: Size, rate: FrameRate, quality: VideoQuality, seconds: number): number =>
  ((videoBitrate(size, rate, quality) + soundBitrate(quality)) * seconds) / 8;

/** The frames that are seen in a stretch of time, from `first` up to but not including `end`. */
export const framesIn = ({ start, end }: { start: number; end: number }, rate: FrameRate): { first: number; end: number } => ({
  first: microsToFrame(micros(start), rate),
  end: microsToFrame(micros(Math.max(start, end - 1)), rate) + 1,
});
