import { DelayLine } from '../DelayLine';
import { dbToGain, gainToDb, smoothing, type EffectDefinition, type ParamSpec } from '../types';

const threshold = (initial: number): ParamSpec => ({ key: 'threshold', label: 'Threshold', min: -80, max: 0, step: 1, initial, unit: 'dB' });
const time = (key: string, label: string, initial: number, min: number, max: number): ParamSpec => ({ key, label, min, max, step: 0.1, initial, unit: 'ms', scale: 'log' });

export const amplify: EffectDefinition = {
  type: 'amplify',
  label: 'Amplify',
  group: 'Level',
  hint: 'Makes everything louder or quieter',
  params: [{ key: 'gain', label: 'Gain', min: -36, max: 36, step: 0.5, initial: 0, unit: 'dB' }],
  create(sampleRate) {
    const keep = smoothing(5, sampleRate);
    let target = 1;
    let gain: number | undefined;
    return {
      update: ({ gain: db = 0 }) => void (target = dbToGain(db)),
      process(left, right) {
        gain ??= target;
        for (let i = 0; i < left.length; i++) {
          gain = target + (gain - target) * keep;
          left[i] = (left[i] as number) * gain;
          right[i] = (right[i] as number) * gain;
        }
      },
    };
  },
};

const KNEE = 6;

export const compressor: EffectDefinition = {
  type: 'compressor',
  label: 'Compressor',
  group: 'Level',
  hint: 'Evens out loud and quiet parts',
  params: [
    threshold(-24),
    { key: 'ratio', label: 'Ratio', min: 1, max: 20, step: 0.1, initial: 3, unit: ':1', scale: 'log' },
    time('attack', 'Attack', 10, 0.1, 200),
    time('release', 'Release', 150, 10, 2000),
    { key: 'makeup', label: 'Make-up gain', min: 0, max: 24, step: 0.5, initial: 0, unit: 'dB' },
  ],
  create(sampleRate) {
    let [limit, slope, attack, release, makeup] = [0, 0, 0, 0, 0];
    /** How far the sound is turned down right now, in decibels. */
    let reduction = 0;
    return {
      update(p) {
        limit = p['threshold'] as number;
        slope = 1 - 1 / (p['ratio'] as number);
        attack = smoothing(p['attack'] as number, sampleRate);
        release = smoothing(p['release'] as number, sampleRate);
        makeup = p['makeup'] as number;
      },
      process(left, right) {
        for (let i = 0; i < left.length; i++) {
          // Both sides are turned down together, so the stereo image stays put.
          const over = gainToDb(Math.max(Math.abs(left[i] as number), Math.abs(right[i] as number))) - limit;
          const excess = over <= -KNEE / 2 ? 0 : over >= KNEE / 2 ? over : (over + KNEE / 2) ** 2 / (2 * KNEE);
          const wanted = excess * slope;
          reduction = wanted + (reduction - wanted) * (wanted > reduction ? attack : release);
          const gain = dbToGain(makeup - reduction);
          left[i] = (left[i] as number) * gain;
          right[i] = (right[i] as number) * gain;
        }
      },
    };
  },
};

const LOOKAHEAD_MS = 5;
const lookahead = (sampleRate: number) => Math.round((LOOKAHEAD_MS / 1000) * sampleRate);

export const limiter: EffectDefinition = {
  type: 'limiter',
  label: 'Limiter',
  group: 'Level',
  hint: 'Never lets the sound get louder than a set level',
  params: [
    { key: 'gain', label: 'Input gain', min: 0, max: 24, step: 0.5, initial: 0, unit: 'dB' },
    { key: 'ceiling', label: 'Ceiling', min: -24, max: 0, step: 0.1, initial: -1, unit: 'dB' },
    time('release', 'Release', 100, 10, 1000),
  ],
  latency: lookahead,
  create(sampleRate) {
    const ahead = lookahead(sampleRate);
    const delays = [new DelayLine(ahead), new DelayLine(ahead)] as const;
    // The lowest gain needed in the coming samples, held for as long as the delay, then averaged over it.
    // The average reaches that gain exactly when the peak comes out, so nothing gets past the ceiling.
    const held = new Float64Array(ahead + 1).fill(1);
    const queue = new Int32Array(ahead + 2);
    let [head, size, now, sum] = [0, 0, 0, ahead];
    const averaged = new Float64Array(ahead).fill(1);
    let [input, ceiling, release] = [1, 1, 0];
    let recovering = 1;
    return {
      update(p) {
        input = dbToGain(p['gain'] as number);
        ceiling = dbToGain(p['ceiling'] as number);
        release = smoothing(p['release'] as number, sampleRate);
      },
      process(left, right) {
        for (let i = 0; i < left.length; i++, now++) {
          const l = (left[i] as number) * input;
          const r = (right[i] as number) * input;
          const peak = Math.max(Math.abs(l), Math.abs(r));
          const needed = peak > ceiling ? ceiling / peak : 1;
          held[now % held.length] = needed;
          const at = (index: number) => (head + index) % queue.length;
          while (size > 0 && (held[(queue[at(size - 1)] as number) % held.length] as number) >= needed) size--;
          queue[at(size++)] = now;
          if ((queue[head] as number) <= now - held.length) {
            head = at(1);
            size--;
          }
          const lowest = held[(queue[head] as number) % held.length] as number;
          recovering = Math.min(lowest, 1 + (recovering - 1) * release);
          sum += recovering - (averaged[now % ahead] as number);
          averaged[now % ahead] = recovering;
          const gain = Math.min(1, sum / ahead);
          delays[0].write(l);
          delays[1].write(r);
          left[i] = delays[0].read(ahead) * gain;
          right[i] = delays[1].read(ahead) * gain;
        }
      },
    };
  },
};

export const gate: EffectDefinition = {
  type: 'gate',
  label: 'Noise gate',
  group: 'Repair',
  hint: 'Turns down the pauses between words or notes',
  params: [
    threshold(-45),
    { key: 'reduction', label: 'Turn down by', min: 0, max: 80, step: 1, initial: 40, unit: 'dB' },
    time('attack', 'Attack', 2, 0.1, 100),
    time('hold', 'Hold', 80, 1, 1000),
    time('release', 'Release', 150, 10, 2000),
  ],
  create(sampleRate) {
    let [open, closed, attack, release, hold] = [0, 0, 0, 0, 0];
    let [gain, wait] = [1, 0];
    return {
      update(p) {
        open = dbToGain(p['threshold'] as number);
        closed = dbToGain(-(p['reduction'] as number));
        attack = smoothing(p['attack'] as number, sampleRate);
        release = smoothing(p['release'] as number, sampleRate);
        hold = ((p['hold'] as number) / 1000) * sampleRate;
      },
      process(left, right) {
        for (let i = 0; i < left.length; i++) {
          if (Math.max(Math.abs(left[i] as number), Math.abs(right[i] as number)) >= open) wait = hold;
          else if (wait > 0) wait--;
          const target = wait > 0 ? 1 : closed;
          gain = target + (gain - target) * (target > gain ? attack : release);
          left[i] = (left[i] as number) * gain;
          right[i] = (right[i] as number) * gain;
        }
      },
    };
  },
};
