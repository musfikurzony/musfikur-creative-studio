import { SPECTRAL_SIZE as SIZE, spectralProcess } from '../spectral';
import type { EffectDefinition, ParamSpec } from '../types';

const range: ParamSpec[] = [
  { key: 'low', label: 'From', min: 40, max: 1000, step: 1, initial: 120, unit: 'Hz', scale: 'log' },
  { key: 'high', label: 'Up to', min: 2000, max: 20_000, step: 10, initial: 10_000, unit: 'Hz', scale: 'log' },
];

/**
 * In most songs the voice is in the middle: the same on the left and the right. These effects look at every frequency
 * by itself and see how alike both sides are, so that wide instruments are told apart from the voice.
 */
const middle = (isolate: boolean, about: Pick<EffectDefinition, 'type' | 'label' | 'hint'>): EffectDefinition => ({
  ...about,
  group: 'Repair',
  params: [{ key: 'amount', label: 'Amount', min: 0, max: 100, step: 1, initial: 100, unit: '%' }, ...range],
  latency: () => SIZE,
  create(sampleRate) {
    let [amount, low, high] = [1, 0, 0];
    const shares = new Float64Array(SIZE / 2 + 1);
    const process = spectralProcess((re, im) => {
      for (let bin = 0; bin <= SIZE / 2; bin++) {
        const mirror = (SIZE - bin) % SIZE;
        const [a, b, c, d] = [re[bin] as number, im[bin] as number, re[mirror] as number, im[mirror] as number];
        // The two sides, taken apart.
        const [lr, li, rr, ri] = [(a + c) / 2, (b - d) / 2, (b + d) / 2, (c - a) / 2];
        const power = lr * lr + li * li + rr * rr + ri * ri;
        const alike = power > 1e-12 ? (2 * (lr * rr + li * ri)) / power : 0;
        const share = Math.max(0, Math.min(1, (alike - 0.5) / 0.45));
        // Softer in time, or single tones would flicker.
        shares[bin] = (shares[bin] as number) * 0.4 + share * 0.6;
        const hz = (bin * sampleRate) / SIZE;
        const voice = hz >= low && hz <= high ? (shares[bin] as number) : 0;
        const [mr, mi] = [(lr + rr) / 2, (li + ri) / 2];
        const [nlr, nli, nrr, nri] = isolate
          ? [lr + amount * (mr * voice - lr), li + amount * (mi * voice - li), rr + amount * (mr * voice - rr), ri + amount * (mi * voice - ri)]
          : [lr - amount * voice * mr, li - amount * voice * mi, rr - amount * voice * mr, ri - amount * voice * mi];
        re[bin] = nlr - nri;
        im[bin] = nli + nrr;
        re[mirror] = nlr + nri;
        im[mirror] = nrr - nli;
      }
    });
    return {
      update(p) {
        [amount, low, high] = [(p['amount'] as number) / 100, p['low'] as number, p['high'] as number];
      },
      process,
    };
  },
});

export const reduceVocals = middle(false, { type: 'reduce-vocals', label: 'Reduce vocals', hint: 'Turns down what is in the middle of a stereo song, which is usually the voice' });
export const isolateVoice = middle(true, { type: 'isolate-voice', label: 'Isolate voice', hint: 'Keeps only what is in the middle of a stereo recording' });
