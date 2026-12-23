import type { Clip } from './timeline';

/** How the picture of a clip sits on the canvas. */
export type Placement = Clip['picture'];

/** The whole picture, as large as fits, in the middle. */
export const PLAIN_PICTURE: Placement = {
  fit: 'contain',
  crop: { left: 0, top: 0, right: 0, bottom: 0 },
  x: 0,
  y: 0,
  scale: 1,
  turns: 0,
  angle: 0,
  flipX: false,
  flipY: false,
  opacity: 1,
};

/** At least this much of the picture stays, in each direction. */
export const MIN_CROPPED = 0.05;
export const MIN_SCALE = 0.05;
export const MAX_SCALE = 10;

export interface Size {
  width: number;
  height: number;
}

export interface Geometry {
  /** The part of the source that is used, in its own pixels. */
  source: { x: number; y: number; width: number; height: number };
  /** Middle of the picture on the canvas, and its size before it is turned. */
  centerX: number;
  centerY: number;
  width: number;
  height: number;
  /** Clockwise, in degrees. */
  rotation: number;
}

export function geometryOf(canvas: Size, picture: Size, { crop, fit, scale, turns, angle, x, y }: Placement): Geometry {
  const source = {
    x: crop.left * picture.width,
    y: crop.top * picture.height,
    width: (1 - crop.left - crop.right) * picture.width,
    height: (1 - crop.top - crop.bottom) * picture.height,
  };
  // A quarter turn swaps the sides, and the picture is fitted as it will be seen.
  const [seenWidth, seenHeight] = turns % 2 ? [source.height, source.width] : [source.width, source.height];
  const [byWidth, byHeight] = [canvas.width / seenWidth, canvas.height / seenHeight];
  const fitted = { contain: Math.min(byWidth, byHeight), cover: Math.max(byWidth, byHeight), original: 1 };
  const zoom = fitted[fit] * scale;
  return {
    source,
    centerX: canvas.width * (0.5 + x),
    centerY: canvas.height * (0.5 + y),
    width: source.width * zoom,
    height: source.height * zoom,
    rotation: turns * 90 + angle,
  };
}

/** Whether a point of the canvas lies on the picture. */
export function contains({ centerX, centerY, width, height, rotation }: Geometry, x: number, y: number): boolean {
  const radians = (-rotation * Math.PI) / 180;
  const [dx, dy] = [x - centerX, y - centerY];
  const along = dx * Math.cos(radians) - dy * Math.sin(radians);
  const across = dx * Math.sin(radians) + dy * Math.cos(radians);
  return Math.abs(along) <= width / 2 && Math.abs(across) <= height / 2;
}

/** Changes one side of the crop, leaving enough of the picture between it and the opposite side. */
export function cropSide(crop: Placement['crop'], side: keyof Placement['crop'], value: number): Placement['crop'] {
  const opposite = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' } as const;
  const most = 1 - MIN_CROPPED - crop[opposite[side]];
  return { ...crop, [side]: Math.max(0, Math.min(most, value)) };
}

/** Brings an angle into the range from -180 to 180. */
export const normalAngle = (degrees: number): number => ((((degrees + 180) % 360) + 360) % 360) - 180;
