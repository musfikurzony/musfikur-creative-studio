import type { MediaItem } from './schema';

const FULL_HD = 1920 * 1080;
/** The longest side of a small copy. The preview is hardly ever larger. */
const SIDE = 1280;

/** Whether a video is so large that a smaller copy is worth it for the preview. */
export function needsSmallCopy({ kind, decodable, width, height, frameRate }: Pick<MediaItem, 'kind' | 'decodable' | 'width' | 'height' | 'frameRate'>): boolean {
  if (kind !== 'video' || !decodable || !width || !height) return false;
  const pixels = width * height;
  return pixels > FULL_HD * 1.2 || pixels * (frameRate ?? 30) > FULL_HD * 65;
}

/** Of the same shape, with even sides, because video formats need them. */
export function smallCopySize({ width, height }: { width: number; height: number }): { width: number; height: number } {
  const scale = Math.min(1, SIDE / Math.max(width, height));
  const even = (side: number) => Math.max(2, Math.round((side * scale) / 2) * 2);
  return { width: even(width), height: even(height) };
}

export const SMALL_COPY_BITRATE = 4_000_000;
