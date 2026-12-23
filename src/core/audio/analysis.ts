import { Biquad, type Coefficients } from '../dsp/biquad';
import { Fft, hann } from '../dsp/fft';
import { trackBeats } from '../ai/beats';
import { gainToDb } from '../dsp/types';
import { estimateTempo, OnsetTracker } from './tempo';

export interface SoundAnalysis {
  seconds: number;
  /** In dBFS. */
  peak: number;
  rms: number;
  /** Integrated loudness in LUFS after ITU-R BS.1770. Null when there is nothing loud enough to measure. */
  loudness: number | null;
  /** Places where the sound is cut off at full level, in seconds, and how many there are. */
  clipping: { count: number; times: number[] };
  /** Pauses, in seconds. */
  silences: { start: number; end: number }[];
  /** How loud it is in dB, once for every LEVEL_SECONDS. */
  levels: Float32Array;
  /** Beats per minute. Null when there is no steady beat. */
  tempo: number | null;
  /** The moments of the beats, in seconds. */
  beats: number[];
  /** Average level per band in dB, evenly spaced on a logarithmic scale. */
  spectrum: Float32Array;
  /** Columns of SPECTRUM_BANDS levels from 0 to 255, low frequencies first. */
  spectrogram: Uint8Array;
  columns: number;
}

export const SPECTRUM_BANDS = 128;
export const LOWEST_HZ = 40;
export const HIGHEST_HZ = 20_000;
const SIZE = 4096;
const MAX_COLUMNS = 900;
const FLOOR_DB = -100;
const MAX_TIMES = 100;
const WINDOW_SECONDS = 0.05;
export const LEVEL_SECONDS = WINDOW_SECONDS;
const SILENCE_DB = -50;
const MIN_SILENCE_SECONDS = 0.5;
const CLIPPED = 0.999;

/** The two filters of BS.1770, which make the measurement hear like an ear, for any sample rate. */
function kWeighting(rate: number): [Coefficients, Coefficients] {
  const shelf = (): Coefficients => {
    const [f, g, q] = [1681.974450955533, 3.999843853973347, 0.7071752369554196];
    const k = Math.tan((Math.PI * f) / rate);
    const high = 10 ** (g / 20);
    const band = high ** 0.4996667741545416;
    const a0 = 1 + k / q + k * k;
    return [(high + (band * k) / q + k * k) / a0, (2 * (k * k - high)) / a0, (high - (band * k) / q + k * k) / a0, (2 * (k * k - 1)) / a0, (1 - k / q + k * k) / a0];
  };
  const pass = (): Coefficients => {
    const [f, q] = [38.13547087602444, 0.5003270373238773];
    const k = Math.tan((Math.PI * f) / rate);
    const a0 = 1 + k / q + k * k;
    return [1, -2, 1, (2 * (k * k - 1)) / a0, (1 - k / q + k * k) / a0];
  };
  return [shelf(), pass()];
}

/** Measures stereo sound fed in pieces, so its length does not matter for memory. */
export class SoundAnalyzer {
  private readonly rate: number;
  private readonly total: number;
  private frames = 0;
  private peak = 0;
  private power = 0;
  // Loudness, in steps of 100 ms.
  private readonly filters: [Biquad, Biquad];
  private readonly steps: number[] = [];
  private stepPower = 0;
  private stepFrames = 0;
  // Clipping
  private clipCount = 0;
  private readonly clipTimes: number[] = [];
  private lastClip = -Infinity;
  // Silence
  private readonly levels: number[] = [];
  private windowPower = 0;
  private windowFrames = 0;
  private quietSince: number | undefined = 0;
  private readonly silences: { start: number; end: number }[] = [];
  // Spectrum
  private readonly fft = new Fft(SIZE);
  private readonly window = hann(SIZE);
  private readonly ring = new Float64Array(SIZE);
  private readonly columns: number;
  private readonly hop: number;
  private readonly spectrogram: Uint8Array;
  private readonly sums = new Float64Array(SPECTRUM_BANDS);
  private transforms = 0;
  private readonly onsets: OnsetTracker;

  constructor(sampleRate: number, totalFrames: number) {
    this.rate = sampleRate;
    this.total = Math.max(1, totalFrames);
    const [shelf, pass] = kWeighting(sampleRate);
    this.filters = [new Biquad(), new Biquad()];
    this.filters[0].set(shelf);
    this.filters[1].set(pass);
    this.columns = Math.max(1, Math.min(MAX_COLUMNS, Math.ceil(totalFrames / 512)));
    this.hop = Math.max(256, Math.floor(this.total / this.columns / 2));
    this.spectrogram = new Uint8Array(this.columns * SPECTRUM_BANDS);
    this.onsets = new OnsetTracker(sampleRate);
  }

  add(left: Float32Array, right: Float32Array): void {
    const [l, r] = [left.slice(), right.slice()];
    for (const filter of this.filters) {
      filter.process(l, 0);
      filter.process(r, 1);
    }
    const stepSize = Math.round(this.rate / 10);
    const windowSize = Math.round(this.rate * WINDOW_SECONDS);
    this.onsets.add(left, right);
    for (let i = 0; i < left.length; i++) {
      const a = left[i] as number;
      const b = right[i] as number;
      const level = Math.max(Math.abs(a), Math.abs(b));
      if (level > this.peak) this.peak = level;
      if (level >= CLIPPED) {
        // Peaks close together are one problem to a listener.
        if (this.frames - this.lastClip > this.rate / 20) {
          this.clipCount += 1;
          if (this.clipTimes.length < MAX_TIMES) this.clipTimes.push(this.frames / this.rate);
        }
        this.lastClip = this.frames;
      }
      const power = (a * a + b * b) / 2;
      this.power += power;
      this.windowPower += power;
      if (++this.windowFrames === windowSize) this.endWindow();
      this.stepPower += (l[i] as number) ** 2 + (r[i] as number) ** 2;
      if (++this.stepFrames === stepSize) {
        this.steps.push(this.stepPower / stepSize);
        this.stepPower = 0;
        this.stepFrames = 0;
      }
      this.ring[this.frames % SIZE] = (a + b) / 2;
      this.frames += 1;
      if (this.frames % this.hop === 0) this.transform();
    }
  }

  finish(): SoundAnalysis {
    if (this.windowFrames > 0) this.endWindow();
    if (this.transforms === 0) this.transform();
    this.endSilence(this.frames / this.rate);
    const onsets = this.onsets.finish();
    const tempo = estimateTempo(onsets, this.onsets.framesPerSecond);
    return {
      seconds: this.frames / this.rate,
      peak: gainToDb(this.peak),
      rms: gainToDb(Math.sqrt(this.power / Math.max(1, this.frames))),
      loudness: this.loudness(),
      clipping: { count: this.clipCount, times: this.clipTimes },
      silences: this.silences,
      levels: Float32Array.from(this.levels),
      tempo,
      beats: tempo === null ? [] : trackBeats(onsets, this.onsets.framesPerSecond, tempo).map((step) => this.onsets.secondsAt(step)),
      spectrum: Float32Array.from(this.sums, (sum) => 10 * Math.log10(sum / Math.max(1, this.transforms) + 1e-10)),
      spectrogram: this.spectrogram,
      columns: this.columns,
    };
  }

  private endWindow() {
    const power = this.windowPower / this.windowFrames;
    this.levels.push(Math.max(FLOOR_DB, 10 * Math.log10(Math.max(1e-12, power))));
    const quiet = power < 10 ** (SILENCE_DB / 10);
    const start = (this.frames + 1 - this.windowFrames) / this.rate;
    if (quiet) this.quietSince ??= Math.max(0, start);
    else this.endSilence(start);
    this.windowPower = 0;
    this.windowFrames = 0;
  }

  private endSilence(end: number) {
    if (this.quietSince !== undefined && end - this.quietSince >= MIN_SILENCE_SECONDS) this.silences.push({ start: this.quietSince, end });
    this.quietSince = undefined;
  }

  private loudness(): number | null {
    // Overlapping blocks of 400 ms. Quiet ones are left out, first by a fixed limit and then a relative one.
    const blocks: number[] = [];
    for (let i = 3; i < this.steps.length; i++) blocks.push(((this.steps[i] as number) + (this.steps[i - 1] as number) + (this.steps[i - 2] as number) + (this.steps[i - 3] as number)) / 4);
    const toLufs = (power: number) => -0.691 + 10 * Math.log10(power);
    const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
    const audible = blocks.filter((power) => toLufs(power) > -70);
    if (audible.length === 0) return null;
    const limit = toLufs(mean(audible)) - 10;
    return toLufs(mean(audible.filter((power) => toLufs(power) > limit)));
  }

  private transform() {
    const re = new Float64Array(SIZE);
    const im = new Float64Array(SIZE);
    for (let i = 0; i < SIZE; i++) re[i] = (this.ring[(this.frames + i) % SIZE] as number) * (this.window[i] as number);
    this.fft.transform(re, im);
    this.transforms += 1;
    const column = Math.min(this.columns - 1, Math.floor((Math.max(0, this.frames - SIZE / 2) / this.total) * this.columns));
    const ratio = HIGHEST_HZ / LOWEST_HZ;
    for (let band = 0; band < SPECTRUM_BANDS; band++) {
      const from = ((LOWEST_HZ * ratio ** (band / SPECTRUM_BANDS)) / this.rate) * SIZE;
      const to = ((LOWEST_HZ * ratio ** ((band + 1) / SPECTRUM_BANDS)) / this.rate) * SIZE;
      if (from >= SIZE / 2) break;
      let loudest = 0;
      for (let bin = Math.floor(from); bin <= Math.min(SIZE / 2 - 1, Math.max(Math.floor(from), Math.ceil(to) - 1)); bin++) {
        loudest = Math.max(loudest, (re[bin] as number) ** 2 + (im[bin] as number) ** 2);
      }
      // A full-level tone gives 0 dB.
      const power = loudest / (SIZE / 4) ** 2;
      this.sums[band] = (this.sums[band] as number) + power;
      const level = Math.round(255 * Math.max(0, Math.min(1, (10 * Math.log10(power + 1e-12) - FLOOR_DB) / -FLOOR_DB)));
      const at = column * SPECTRUM_BANDS + band;
      if (level > (this.spectrogram[at] as number)) this.spectrogram[at] = level;
    }
  }
}
