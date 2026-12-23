import type { VisualSettings } from './settings';
import type { SceneSound } from './sound';

export type SceneContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface TemplateParam {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  initial: number;
  /** A switch is 0 or 1. */
  as: 'percent' | 'number' | 'seconds' | 'milliseconds' | 'switch';
}

/** Everything a template draws with. */
export interface Scene {
  context: SceneContext;
  /** In the project's own pixels, whatever the size of the picture that is made. */
  width: number;
  height: number;
  /** On the timeline, in seconds. */
  time: number;
  /** Seconds since the clip began. */
  since: number;
  /** Runs at the speed the user chose. For movement that does not come from the sound. */
  clock: number;
  frame: number;
  framesPerSecond: number;
  sound: SceneSound;
  settings: VisualSettings;
  /** One of the template's own settings. */
  param(key: string): number;
  /** The color for a place from 0 to 1, or for how loud it is there, as the user chose. */
  color(position: number, level?: number): string;
  /** A color between the three, whatever the user chose. */
  mix(position: number, opacity?: number): string;
  /** Draws the chosen image over a square, cut to fill it. False when there is none. */
  image(x: number, y: number, side: number): boolean;
  /** For `context.font`, in the chosen typeface. */
  font(pixels: number): string;
}

/**
 * A visualizer design. Each is a module of its own that knows nothing about the others. To add one, write its
 * module and list it in registry.ts.
 *
 * `draw` must give the same picture whenever it gets the same scene. It may not remember anything, use the clock
 * of the computer or real random numbers, or the finished video would differ from the preview.
 */
export interface VisualTemplate {
  id: string;
  name: string;
  params: readonly TemplateParam[];
  /** Which of the shared settings make a difference. */
  uses?: readonly ('image' | 'words' | 'lines' | 'colorBy')[];
  /** How many seconds of sound it looks at around the frame, when that is more than usual. */
  reach?(param: (key: string) => number): { before: number; after: number };
  draw(scene: Scene): void;
}

export const percent = (key: string, label: string, initial: number, min = 0, max = 1): TemplateParam => ({ key, label, min, max, step: 0.01, initial, as: 'percent' });
export const count = (key: string, label: string, initial: number, min: number, max: number): TemplateParam => ({ key, label, min, max, step: 1, initial, as: 'number' });
export const toggle = (key: string, label: string, initial: 0 | 1): TemplateParam => ({ key, label, min: 0, max: 1, step: 1, initial, as: 'switch' });

/** A random-looking number from 0 to 1 that is always the same for the same input. */
export function scatter(a: number, b = 0, c = 0): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35) ^ Math.imul(c + 0x165667b1, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** The spectrum twice, once mirrored, so that it closes to a circle without a seam. */
export const mirrored = (values: Float32Array): Float32Array => Float32Array.from({ length: values.length * 2 }, (_, i) => values[i < values.length ? i : 2 * values.length - 1 - i] as number);

/** A smooth closed line through points. */
export function closedCurve(context: SceneContext, points: readonly (readonly [number, number])[]): void {
  const between = (a: readonly [number, number], b: readonly [number, number]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as const;
  const [first, last] = [points[0], points.at(-1)];
  if (!first || !last) return;
  context.beginPath();
  context.moveTo(...between(last, first));
  points.forEach((point, i) => context.quadraticCurveTo(...point, ...between(point, points[i + 1] ?? first)));
  context.closePath();
}
