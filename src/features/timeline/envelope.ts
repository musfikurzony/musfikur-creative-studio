/** What the height of a clip stands for, in dB. Louder and quieter points are shown at the edge. */
export const TOP_DB = 12;
export const BOTTOM_DB = -48;

/** Where a volume is drawn, from 0 at the top to 1. */
export const heightOf = (gain: number): number => Math.max(0, Math.min(1, (TOP_DB - gain) / (TOP_DB - BOTTOM_DB)));

/** How much dragging a point by one pixel changes, on the clip as it is on the screen. */
export function dbPerPixel(viewport: HTMLElement | null, clipId: string): number {
  const line = viewport?.querySelector(`[data-clip-id="${CSS.escape(clipId)}"] [data-envelope]`);
  return (TOP_DB - BOTTOM_DB) / Math.max(20, line?.getBoundingClientRect().height ?? 60);
}
