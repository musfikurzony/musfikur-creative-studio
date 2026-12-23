import type { EffectSettings } from '@/core/dsp/EffectChain';

export const EFFECTS_PROCESSOR = 'mcs-effects';
export const CAPTURE_PROCESSOR = 'mcs-capture';

export interface EffectsOptions {
  effects: EffectSettings[];
  wait: number;
}

export type EffectsMessage = { type: 'update'; effects: EffectSettings[] } | { type: 'stop' };

/** A piece of a recording. `time` is when its first sample was captured, on the audio clock. */
export interface CapturedBlock {
  time: number;
  channels: Float32Array[];
}
export type CaptureMessage = { type: 'pause' } | { type: 'resume' } | { type: 'finish' };
export type CaptureEvent = { type: 'block'; block: CapturedBlock } | { type: 'finished' };
