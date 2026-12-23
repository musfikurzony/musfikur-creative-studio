import { Biquad, design } from '../biquad';
import type { EffectDefinition, ParamSpec } from '../types';

const frequency = (key: string, label: string, initial: number, min = 20, max = 20_000): ParamSpec => ({ key, label, min, max, step: 1, initial, unit: 'Hz', scale: 'log' });
const gain = (key: string, label: string, reach = 18): ParamSpec => ({ key, label, min: -reach, max: reach, step: 0.5, initial: 0, unit: 'dB' });
const width = (key: string, label: string): ParamSpec => ({ key, label, min: 0.3, max: 10, step: 0.1, initial: 1, unit: 'Q', scale: 'log' });

type Values = Readonly<Record<string, number>>;

/** A row of filters, one after another. */
const filterBank = (count: number, tune: (filters: Biquad[], values: Values, sampleRate: number) => void) => (sampleRate: number) => {
  const filters = Array.from({ length: count }, () => new Biquad());
  return {
    update: (values: Values) => tune(filters, values, sampleRate),
    process(left: Float32Array, right: Float32Array) {
      for (const filter of filters) {
        filter.process(left, 0);
        filter.process(right, 1);
      }
    },
  };
};

// Two filters with these widths make one steep, even slope of 24 dB per octave.
const STEEP = [0.541, 1.307] as const;
const v = (values: Values, key: string) => values[key] as number;

export const highPass: EffectDefinition = {
  type: 'high-pass',
  label: 'High-pass filter',
  group: 'Tone',
  hint: 'Removes rumble and other low sounds',
  params: [frequency('frequency', 'Remove below', 80, 20, 5000)],
  create: filterBank(2, (filters, values, rate) => filters.forEach((f, i) => f.set(design('highpass', rate, v(values, 'frequency'), STEEP[i as 0 | 1])))),
};

export const lowPass: EffectDefinition = {
  type: 'low-pass',
  label: 'Low-pass filter',
  group: 'Tone',
  hint: 'Removes hiss and other high sounds',
  params: [frequency('frequency', 'Remove above', 8000, 100, 20_000)],
  create: filterBank(2, (filters, values, rate) => filters.forEach((f, i) => f.set(design('lowpass', rate, v(values, 'frequency'), STEEP[i as 0 | 1])))),
};

const BANDS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16_000];

export const graphicEq: EffectDefinition = {
  type: 'graphic-eq',
  label: 'Graphic equalizer',
  group: 'Tone',
  hint: 'Ten fixed bands from bass to treble',
  params: BANDS.map((hz) => gain(`b${hz}`, hz < 1000 ? `${hz} Hz` : `${hz / 1000} kHz`, 12)),
  create: filterBank(BANDS.length, (filters, values, rate) => filters.forEach((f, i) => f.set(design('peak', rate, BANDS[i] as number, 1.41, v(values, `b${BANDS[i]}`))))),
};

export const parametricEq: EffectDefinition = {
  type: 'parametric-eq',
  label: 'Parametric equalizer',
  group: 'Tone',
  hint: 'Four bands you can place anywhere',
  params: [
    gain('lowGain', 'Bass'),
    frequency('lowFrequency', 'Bass below', 120, 20, 1000),
    gain('aGain', 'Band A'),
    frequency('aFrequency', 'Band A centre', 500),
    width('aQ', 'Band A narrowness'),
    gain('bGain', 'Band B'),
    frequency('bFrequency', 'Band B centre', 3000),
    width('bQ', 'Band B narrowness'),
    gain('highGain', 'Treble'),
    frequency('highFrequency', 'Treble above', 8000, 1000, 20_000),
  ],
  create: filterBank(4, ([low, a, b, high], values, rate) => {
    low?.set(design('lowshelf', rate, v(values, 'lowFrequency'), 0.707, v(values, 'lowGain')));
    a?.set(design('peak', rate, v(values, 'aFrequency'), v(values, 'aQ'), v(values, 'aGain')));
    b?.set(design('peak', rate, v(values, 'bFrequency'), v(values, 'bQ'), v(values, 'bGain')));
    high?.set(design('highshelf', rate, v(values, 'highFrequency'), 0.707, v(values, 'highGain')));
  }),
};
