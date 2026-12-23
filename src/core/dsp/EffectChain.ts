import { DelayLine } from './DelayLine';
import { findEffect, resolveParams } from './registry';
import type { Params, Processor } from './types';

export interface EffectSettings {
  id: string;
  type: string;
  enabled: boolean;
  params: Params;
}

/** By how many samples a row of effects delays the sound. */
export const chainLatency = (effects: readonly EffectSettings[], sampleRate: number): number =>
  effects.reduce((sum, { type, enabled }) => sum + ((enabled && findEffect(type)?.latency?.(sampleRate)) || 0), 0);

export const isHeard = ({ type, enabled }: EffectSettings): boolean => enabled && findEffect(type) !== undefined;

/** The effects of one track, or of the whole mix, one after another. Used live and for rendering files. */
export class EffectChain {
  private links: { id: string; type: string; processor: Processor }[] = [];
  private readonly delays: readonly [DelayLine, DelayLine] | undefined;
  private readonly sampleRate: number;
  private readonly wait: number;

  /** `wait` delays the sound further, so that all tracks stay in time with the one that is latest. */
  constructor(sampleRate: number, wait = 0) {
    this.sampleRate = sampleRate;
    this.wait = wait;
    if (wait > 0) this.delays = [new DelayLine(wait), new DelayLine(wait)];
  }

  /** Effects that stay keep their state, so a slider can move without interrupting the sound. */
  update(effects: readonly EffectSettings[]): void {
    this.links = effects.filter(isHeard).flatMap(({ id, type, params }) => {
      const definition = findEffect(type);
      if (!definition) return [];
      const link = this.links.find((l) => l.id === id && l.type === type) ?? { id, type, processor: definition.create(this.sampleRate) };
      link.processor.update(resolveParams(definition, params), params);
      return [link];
    });
  }

  process(left: Float32Array, right: Float32Array): void {
    for (const { processor } of this.links) processor.process(left, right);
    if (!this.delays) return;
    for (const [channel, data] of [left, right].entries()) {
      const line = this.delays[channel as 0 | 1];
      for (let i = 0; i < data.length; i++) {
        line.write(data[i] as number);
        data[i] = line.read(this.wait);
      }
    }
  }
}
