/** Pixels per second. Above the maximum, single waveform peaks would become visible steps. */
export const MAX_ZOOM = 400;
const ABSOLUTE_MIN_ZOOM = 0.02;
export const ZOOM_STEP = 1.5;
/** Room after the last clip, so its end is not glued to the edge. */
export const END_SPACE = 80;

/** The zoom at which everything fits in the visible width. Short projects are not blown up absurdly. */
export const fitZoom = (seconds: number, width: number): number =>
  Math.min(MAX_ZOOM, Math.max(ABSOLUTE_MIN_ZOOM, seconds > 0 && width > END_SPACE ? (width - END_SPACE) / seconds : 40));

/** Zooming out stops where everything fits. */
export const clampZoom = (zoom: number, fit: number): number => Math.min(MAX_ZOOM, Math.max(Math.min(fit, 40), zoom));

/** The scroll position that keeps the moment under `anchorX` where it is while the zoom changes. */
export const scrollForZoom = (scrollLeft: number, anchorX: number, from: number, to: number): number =>
  Math.max(0, ((scrollLeft + anchorX) / from) * to - anchorX);
