import { DelayLine } from '../DelayLine';
import type { EffectDefinition, ParamSpec } from '../types';

const percent = (key: string, label: string, initial: number, max = 100): ParamSpec => ({ key, label, min: 0, max, step: 1, initial, unit: '%' });
const rate = (initial: number): ParamSpec => ({ key: 'rate', label: 'Speed', min: 0.05, max: 10, step: 0.01, initial, unit: 'Hz', scale: 'log' });

// Echo times of the Freeverb design by "Jezar at Dreampoint", in samples at 44.1 kHz.
const COMBS = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617];
const ALLPASSES = [556, 441, 341, 225];
const SPREAD = 23;

export const reverb: EffectDefinition = {
  type: 'reverb',
  label: 'Reverb',
  group: 'Space',
  hint: 'Places the sound in a room or a hall',
  params: [
    percent('size', 'Room size', 60),
    percent('damping', 'Damping', 40),
    { key: 'predelay', label: 'Distance', min: 0, max: 120, step: 1, initial: 15, unit: 'ms' },
    percent('mix', 'Amount', 25),
  ],
  create(sampleRate) {
    const scale = sampleRate / 44_100;
    const side = (offset: number) => ({
      combs: COMBS.map((n) => ({ line: new DelayLine((n + offset) * scale), length: Math.round((n + offset) * scale) - 1, low: 0 })),
      allpasses: ALLPASSES.map((n) => ({ line: new DelayLine((n + offset) * scale), length: Math.round((n + offset) * scale) - 1 })),
    });
    const sides = [side(0), side(SPREAD)];
    const before = new DelayLine(0.13 * sampleRate);
    let [feedback, damping, predelay, wet, dry] = [0, 0, 0, 0, 1];
    const run = ({ combs, allpasses }: ReturnType<typeof side>, input: number) => {
      let sum = 0;
      for (const comb of combs) {
        const out = comb.line.read(comb.length);
        comb.low = out * (1 - damping) + comb.low * damping;
        comb.line.write(input + comb.low * feedback);
        sum += out;
      }
      for (const { line, length } of allpasses) {
        const out = line.read(length);
        line.write(sum + out * 0.5);
        sum = out - sum;
      }
      return sum;
    };
    return {
      update(p) {
        feedback = 0.7 + ((p['size'] as number) / 100) * 0.28;
        damping = ((p['damping'] as number) / 100) * 0.5;
        predelay = ((p['predelay'] as number) / 1000) * sampleRate;
        const mix = (p['mix'] as number) / 100;
        wet = Math.sin((mix * Math.PI) / 2) * 0.05;
        dry = Math.cos((mix * Math.PI) / 2);
      },
      process(left, right) {
        for (let i = 0; i < left.length; i++) {
          const l = left[i] as number;
          const r = right[i] as number;
          before.write(l + r + 1e-18);
          const input = before.read(predelay);
          left[i] = l * dry + run(sides[0] as ReturnType<typeof side>, input) * wet;
          right[i] = r * dry + run(sides[1] as ReturnType<typeof side>, input) * wet;
        }
      },
    };
  },
};

const MAX_ECHO_MS = 2000;

/** Echo and delay are the same machine with different starting points. */
const echoLike = (definition: Pick<EffectDefinition, 'type' | 'label' | 'hint'>, time: number, feedback: number, mix: number): EffectDefinition => ({
  ...definition,
  group: 'Space',
  params: [
    { key: 'time', label: 'Time', min: 20, max: MAX_ECHO_MS, step: 1, initial: time, unit: 'ms', scale: 'log' },
    percent('feedback', 'Repeats', feedback, 95),
    percent('bounce', 'Bounce left and right', 0),
    percent('mix', 'Amount', mix),
  ],
  create(sampleRate) {
    const lines = [new DelayLine((MAX_ECHO_MS / 1000) * sampleRate), new DelayLine((MAX_ECHO_MS / 1000) * sampleRate)] as const;
    let [target, repeat, bounce, wet] = [0, 0, 0, 0];
    let delay: number | undefined;
    return {
      update(p) {
        target = ((p['time'] as number) / 1000) * sampleRate - 1;
        repeat = (p['feedback'] as number) / 100;
        bounce = (p['bounce'] as number) / 100;
        wet = (p['mix'] as number) / 100;
      },
      process(left, right) {
        delay ??= target;
        for (let i = 0; i < left.length; i++) {
          // Sliding to a new time bends the pitch for a moment, like tape, instead of crackling.
          if (delay !== target) delay = Math.abs(target - delay) < 0.01 ? target : delay + (target - delay) * 0.0005;
          const l = left[i] as number;
          const r = right[i] as number;
          const el = lines[0].read(delay);
          const er = lines[1].read(delay);
          const middle = (l + r) / 2;
          // With full bounce, everything enters on the left and crosses over on each repeat.
          lines[0].write(l * (1 - bounce) + middle * bounce + repeat * (el * (1 - bounce) + er * bounce));
          lines[1].write(r * (1 - bounce) + (bounce ? repeat * er * (1 - bounce) + el * bounce : repeat * er));
          left[i] = l + el * wet;
          right[i] = r + er * wet;
        }
      },
    };
  },
});

export const echo = echoLike({ type: 'echo', label: 'Echo', hint: 'Repeats that fade away' }, 350, 45, 35);
export const delay = echoLike({ type: 'delay', label: 'Delay', hint: 'One short repeat that thickens the sound' }, 90, 0, 60);

interface Sweep {
  /** Delay in milliseconds at the shallowest and deepest point. */
  base: number;
  reach: number;
  feedback: boolean;
}

const sweeping = (definition: Pick<EffectDefinition, 'type' | 'label' | 'hint' | 'params'>, { base, reach, feedback }: Sweep): EffectDefinition => ({
  ...definition,
  group: 'Space',
  create(sampleRate) {
    const lines = [new DelayLine(((base + reach) / 1000) * sampleRate + 4), new DelayLine(((base + reach) / 1000) * sampleRate + 4)] as const;
    let [phase, step, depth, wet, back] = [0, 0, 0, 0, 0];
    return {
      update(p) {
        step = (2 * Math.PI * (p['rate'] as number)) / sampleRate;
        depth = (p['depth'] as number) / 100;
        wet = (p['mix'] as number) / 100;
        back = feedback ? (p['feedback'] as number) / 100 : 0;
      },
      process(left, right) {
        for (let i = 0; i < left.length; i++) {
          phase += step;
          if (phase > 2 * Math.PI) phase -= 2 * Math.PI;
          // The two sides sweep a quarter turn apart, which makes the sound wide.
          for (const side of [0, 1] as const) {
            const data = side === 0 ? left : right;
            const sweep = 0.5 + 0.5 * Math.sin(phase + side * (Math.PI / 2));
            const out = lines[side].read(((base + reach * depth * sweep) / 1000) * sampleRate);
            const input = data[i] as number;
            lines[side].write(input + out * back);
            data[i] = input * (1 - wet / 2) + out * wet * 0.7;
          }
        }
      },
    };
  },
});

export const chorus = sweeping(
  { type: 'chorus', label: 'Chorus', hint: 'Makes one voice sound like several', params: [rate(0.8), percent('depth', 'Depth', 40), percent('mix', 'Amount', 50)] },
  { base: 12, reach: 12, feedback: false },
);

export const flanger = sweeping(
  {
    type: 'flanger',
    label: 'Flanger',
    hint: 'A sweeping, jet-like sound',
    params: [rate(0.25), percent('depth', 'Depth', 70), percent('feedback', 'Intensity', 50, 95), percent('mix', 'Amount', 70)],
  },
  { base: 0.5, reach: 6, feedback: true },
);

export const stereoWidth: EffectDefinition = {
  type: 'stereo-width',
  label: 'Stereo width',
  group: 'Space',
  hint: 'From mono to extra wide. Does nothing to mono sounds',
  params: [percent('width', 'Width', 140, 200)],
  create() {
    let width = 1;
    return {
      update: (p) => void (width = (p['width'] as number) / 100),
      process(left, right) {
        for (let i = 0; i < left.length; i++) {
          const middle = ((left[i] as number) + (right[i] as number)) / 2;
          const side = (((left[i] as number) - (right[i] as number)) / 2) * width;
          left[i] = middle + side;
          right[i] = middle - side;
        }
      },
    };
  },
};
