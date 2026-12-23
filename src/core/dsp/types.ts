export type ParamValue = number | string | boolean;
export type Params = Readonly<Record<string, ParamValue>>;

export interface ParamSpec {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  initial: number;
  unit: 'dB' | 'Hz' | 'ms' | '%' | ':1' | 'Q';
  /** Equal steps sound equal for frequencies and times when they multiply. */
  scale?: 'log';
}

/** Changes stereo sound in place. Keeps its own state, so blocks of any size give the same result. */
export interface Processor {
  update(params: Readonly<Record<string, number>>, raw: Params): void;
  process(left: Float32Array, right: Float32Array): void;
}

export interface EffectDefinition {
  type: string;
  label: string;
  group: 'Tone' | 'Level' | 'Space' | 'Repair';
  hint: string;
  params: readonly ParamSpec[];
  /** By how many samples the sound comes out late. */
  latency?(sampleRate: number): number;
  create(sampleRate: number): Processor;
}

export const dbToGain = (db: number): number => 10 ** (db / 20);
export const gainToDb = (gain: number): number => 20 * Math.log10(Math.max(gain, 1e-9));

/** How much of the old value a one-pole smoother keeps per sample. */
export const smoothing = (ms: number, sampleRate: number): number => Math.exp(-1 / Math.max(1, (ms / 1000) * sampleRate));
