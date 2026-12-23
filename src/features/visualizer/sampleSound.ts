import type { SceneSound } from '@/core/visualizer/sound';

const beat = (frames: number) => Math.max(0, 1 - (((frames % 14) + 14) % 14) / 9);
const energy = (ago: number) => ({ bass: 0.35 + beat(ago) * 0.5, mid: 0.55, treble: 0.45, level: 0.3 + beat(ago) * 0.4 });

/** A made-up sound for the small pictures of the designs. Projects are always drawn from their own sound. */
export const SAMPLE_SOUND: SceneSound = {
  ...energy(2),
  kick: 0.4,
  bands: (count) => Float32Array.from({ length: count }, (_, i) => Math.max(0.06, (0.95 - (i / count) * 0.55) * (0.55 + 0.45 * Math.sin((i / count) * 21 + 1) * Math.cos((i / count) * 8)))),
  past: energy,
  kickAt: (ago) => (beat(ago) > 0.8 ? 0.8 : 0),
  wave: (count) => Float32Array.from({ length: count }, (_, i) => 0.6 * Math.sin((i / count) * 6 * Math.PI) * (0.6 + 0.4 * Math.sin((i / count) * 23))),
  peak: (index) => 0.25 + 0.6 * Math.abs(Math.sin(index * 0.41) * Math.cos(index * 0.13)),
};
