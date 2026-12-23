import { Fft, hann } from '../fft';
import { SPECTRAL_HOP as HOP, SPECTRAL_SIZE as SIZE, spectralProcess } from '../spectral';
import { dbToGain, gainToDb, type EffectDefinition } from '../types';

const BANDS = 64;
const [LOWEST, HIGHEST] = [40, 20_000];

const bandOf = (hz: number) => (Math.log(Math.max(LOWEST, Math.min(HIGHEST, hz)) / LOWEST) / Math.log(HIGHEST / LOWEST)) * (BANDS - 1);

/** Listens to a stretch with only noise and describes it as text that fits in a project: 64 levels in decibels. */
export class NoiseProfiler {
  private readonly fft = new Fft(SIZE);
  private readonly window = hann(SIZE);
  private readonly sums = new Float64Array(BANDS);
  private readonly counts = new Float64Array(BANDS);
  private readonly frame = new Float64Array(SIZE);
  private filled = 0;
  private readonly sampleRate: number;

  constructor(sampleRate: number) {
    this.sampleRate = sampleRate;
  }

  add(left: Float32Array, right: Float32Array): void {
    for (let i = 0; i < left.length; i++) {
      this.frame[this.filled++] = ((left[i] as number) + (right[i] as number)) / 2;
      if (this.filled < SIZE) continue;
      this.filled = 0;
      const re = this.frame.map((value, n) => value * (this.window[n] as number));
      const im = new Float64Array(SIZE);
      this.fft.transform(re, im);
      for (let bin = 1; bin < SIZE / 2; bin++) {
        const band = Math.round(bandOf((bin * this.sampleRate) / SIZE));
        this.sums[band] = (this.sums[band] as number) + (re[bin] as number) ** 2 + (im[bin] as number) ** 2;
        this.counts[band] = (this.counts[band] as number) + 1;
      }
    }
  }

  /** Undefined when the stretch was too short. */
  finish(): string | undefined {
    if (!this.counts.some((count) => count > 0)) return undefined;
    let last = -120;
    return Array.from(this.sums, (sum, band) => {
      // Low bands can be narrower than the analysis can tell apart. They take their neighbour's level.
      if (this.counts[band]) last = Math.round(gainToDb(Math.sqrt(sum / (this.counts[band] as number))));
      return last;
    }).join(',');
  }
}

export const noiseReduction: EffectDefinition = {
  type: 'noise-reduction',
  label: 'Noise reduction',
  group: 'Repair',
  hint: 'Learns a steady noise, such as a fan, and removes it',
  params: [
    { key: 'reduction', label: 'Remove', min: 0, max: 40, step: 1, initial: 15, unit: 'dB' },
    { key: 'sensitivity', label: 'Sensitivity', min: 0, max: 24, step: 1, initial: 9, unit: 'dB' },
  ],
  latency: () => SIZE,
  create(sampleRate) {
    const gains = new Float64Array(SIZE / 2 + 1).fill(1);
    const wanted = new Float64Array(SIZE / 2 + 1);
    let thresholds: Float64Array | undefined;
    let floor = 1;
    const keep = Math.exp(-HOP / (0.06 * sampleRate));

    const process = spectralProcess((re, im) => {
      if (!thresholds) return;
      for (let bin = 0; bin <= SIZE / 2; bin++) {
        const mirror = (SIZE - bin) % SIZE;
        // The power of both sides together, averaged.
        const power = ((re[bin] as number) ** 2 + (im[bin] as number) ** 2 + (re[mirror] as number) ** 2 + (im[mirror] as number) ** 2) / 4;
        wanted[bin] = Math.sqrt(power) > (thresholds[bin] as number) ? 1 : floor;
      }
      for (let bin = 0; bin <= SIZE / 2; bin++) {
        // Averaging neighbours and closing slowly avoids the bubbling sound of single tones switching.
        const near = ((wanted[Math.max(0, bin - 1)] as number) + 2 * (wanted[bin] as number) + (wanted[Math.min(SIZE / 2, bin + 1)] as number)) / 4;
        gains[bin] = Math.max(near, near + ((gains[bin] as number) - near) * keep);
      }
      for (let bin = 0; bin < SIZE; bin++) {
        const gain = gains[bin <= SIZE / 2 ? bin : SIZE - bin] as number;
        re[bin] = (re[bin] as number) * gain;
        im[bin] = (im[bin] as number) * gain;
      }
    });

    return {
      update(p, raw) {
        floor = dbToGain(-(p['reduction'] as number));
        const levels = typeof raw['profile'] === 'string' ? raw['profile'].split(',').map(Number) : [];
        if (levels.length !== BANDS || levels.some((level) => !Number.isFinite(level))) {
          thresholds = undefined;
          return;
        }
        thresholds = Float64Array.from({ length: SIZE / 2 + 1 }, (_, bin) => {
          const band = bandOf((bin * sampleRate) / SIZE);
          const [low, high] = [levels[Math.floor(band)] as number, levels[Math.ceil(band)] as number];
          return dbToGain(low + (high - low) * (band % 1) + (p['sensitivity'] as number));
        });
      },
      process,
    };
  },
};
