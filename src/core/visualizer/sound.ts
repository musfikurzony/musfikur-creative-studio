import { Fft, hann } from '../dsp/fft';
import type { VisualSettings } from './settings';

/** How much there is of low, middle and high sounds, and of everything together. From 0 to 1. */
export interface Energy {
  bass: number;
  mid: number;
  treble: number;
  level: number;
}

/** What a template can ask about the sound at the moment it draws. */
export interface SceneSound extends Energy {
  /** A sudden rise in the low sounds, such as a drum. From 0 to 1. */
  kick: number;
  /** The spectrum from low to high, from 0 to 1. `fall` is how many seconds a peak takes to come down, instead of the user's setting. */
  bands(count: number, fall?: number): Float32Array;
  /** The energy some frames ago, without smoothing. Lets things that began earlier be drawn without remembering them. */
  past(frames: number): Energy;
  kickAt(frames: number): number;
  /** The curve of the sound around now, from -1 to 1. It starts where the curve rises through zero, so that a steady tone stands still. */
  wave(count: number, seconds: number): Float32Array;
  /** The loudest sample in one of the equal parts that time is divided in, `perSecond` of them. */
  peak(index: number, perSecond: number): number;
}

/** Copies mono samples of the project's sound, silence where there is none. */
export type ReadSamples = (from: number, target: Float32Array) => void;

/** Longest time a peak takes to come down. */
export const MAX_FALL = 1.6;
const RANGES = { bass: [35, 200], mid: [200, 3000], treble: [3000, 14_000] } as const;
/** Where the lowest and highest levels lie, after the tilt. */
const [FLOOR_DB, FULL_DB] = [-60, -14];
/** Music has much less power in its high tones. In dB for each octave away from 1000 Hz. */
const TILT = 3;
const KICK_SECONDS = 0.45;
const MAX_CACHED = 400;

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const windows = new Map<number, { fft: Fft; hann: Float64Array; re: Float64Array; im: Float64Array; samples: Float32Array }>();
const toolsFor = (size: number) => {
  let tools = windows.get(size);
  if (!tools) windows.set(size, (tools = { fft: new Fft(size), hann: hann(size), re: new Float64Array(size), im: new Float64Array(size), samples: new Float32Array(size) }));
  return tools;
};

function remember<K, V>(cache: Map<K, V>, key: K, make: () => V): V {
  const known = cache.get(key);
  if (known !== undefined) return known;
  const value = make();
  // The oldest goes first. Playback moves on, so it is not needed again.
  if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value as K);
  cache.set(key, value);
  return value;
}

type Listening = Pick<VisualSettings, 'fftSize' | 'low' | 'high' | 'bass' | 'mid' | 'treble' | 'smoothing'>;

/**
 * Measures the sound for the frames of one visualizer.
 *
 * Every answer depends only on the sound around a frame and the settings, never on which frames were asked for
 * before. So a frame looks the same while playing, after a jump, in a saved image and in a finished video.
 */
export class SoundEye {
  private readonly read: ReadSamples;
  private readonly rate: number;
  private readonly fps: number;
  private settings: Listening;
  private readonly spectra = new Map<number, Float32Array>();
  private readonly shapes = new Map<string, Float32Array>();
  private readonly energies = new Map<number, Energy>();
  private readonly peaks = new Map<string, number>();

  constructor(read: ReadSamples, sampleRate: number, framesPerSecond: number, settings: Listening) {
    this.read = read;
    this.rate = sampleRate;
    this.fps = framesPerSecond;
    this.settings = settings;
  }

  set(settings: Listening): void {
    const before = this.settings;
    this.settings = settings;
    if (before.fftSize !== settings.fftSize) this.spectra.clear();
    if ((['fftSize', 'low', 'high', 'bass', 'mid', 'treble'] as const).some((key) => before[key] !== settings[key])) {
      this.shapes.clear();
      this.energies.clear();
    }
  }

  at(frame: number): SceneSound {
    const { smoothing } = this.settings;
    const usual = 0.08 + smoothing * smoothing * (MAX_FALL - 0.08);
    const settled = (pick: (energy: Energy) => number) => this.falling(usual, (ago) => pick(this.energy(frame - ago)));
    return {
      bass: settled((e) => e.bass),
      mid: settled((e) => e.mid),
      treble: settled((e) => e.treble),
      level: settled((e) => e.level),
      kick: this.falling(0.35, (ago) => this.kick(frame - ago)),
      past: (frames) => this.energy(frame - Math.round(frames)),
      kickAt: (frames) => this.kick(frame - Math.round(frames)),
      bands: (count, fall = usual) => {
        const result = new Float32Array(count);
        const steps = Math.ceil(fall * this.fps);
        for (let ago = 0; ago < steps; ago++) {
          const shape = this.shape(frame - ago, count);
          const less = ago / steps;
          for (let i = 0; i < count; i++) {
            const value = (shape[i] as number) - less;
            if (value > (result[i] as number)) result[i] = value;
          }
        }
        return result;
      },
      wave: (count, seconds) => this.wave(frame, count, seconds),
      peak: (index, perSecond) => this.peak(index, perSecond),
    };
  }

  /** The highest value of the last moments, each lowered by how long ago it was. */
  private falling(seconds: number, value: (ago: number) => number): number {
    const steps = Math.ceil(seconds * this.fps);
    let highest = 0;
    for (let ago = 0; ago < steps; ago++) highest = Math.max(highest, value(ago) - ago / steps);
    return highest;
  }

  /** In dB for each frequency. A tone at full level gives 0. */
  private spectrum(frame: number): Float32Array {
    return remember(this.spectra, frame, () => {
      const size = this.settings.fftSize;
      const tools = toolsFor(size);
      const { re, im, samples } = tools;
      this.read(Math.round((frame / this.fps) * this.rate) - size / 2, samples);
      let silent = true;
      for (let i = 0; i < size; i++) {
        const sample = samples[i] as number;
        if (sample !== 0) silent = false;
        re[i] = sample * (tools.hann[i] as number);
      }
      const result = new Float32Array(size / 2);
      if (silent) return result.fill(-120);
      im.fill(0);
      tools.fft.transform(re, im);
      const full = (size / 4) ** 2;
      for (let i = 0; i < size / 2; i++) result[i] = 10 * Math.log10(((re[i] as number) ** 2 + (im[i] as number) ** 2) / full + 1e-12);
      return result;
    });
  }

  /** How strong the sound is between two frequencies, from 0 to 1, before sensitivity. */
  private strength(spectrum: Float32Array, from: number, to: number): number {
    const perHz = this.settings.fftSize / this.rate;
    const [first, last] = [from * perHz, to * perHz];
    if (first >= spectrum.length - 1) return 0;
    let loudest = -120;
    // Between two measured frequencies, a value in between is used. Otherwise low bands would look like stairs.
    const middle = Math.min(spectrum.length - 2, (first + last) / 2);
    const left = Math.floor(middle);
    if (last - first < 1) loudest = (spectrum[left] as number) + ((spectrum[left + 1] as number) - (spectrum[left] as number)) * (middle - left);
    else for (let i = Math.ceil(first); i <= Math.min(spectrum.length - 1, last); i++) loudest = Math.max(loudest, spectrum[i] as number);
    const tilt = TILT * Math.log2(Math.sqrt(from * to) / 1000);
    return clamp((loudest + tilt - FLOOR_DB) / (FULL_DB - FLOOR_DB));
  }

  /** Goes over smoothly from the setting for low sounds to the one for high sounds. */
  private sensitivity(hz: number): number {
    const { bass, mid, treble } = this.settings;
    const blend = (from: number, to: number) => clamp(Math.log(hz / from) / Math.log(to / from));
    const low = blend(150, 400);
    const high = blend(2000, 5000);
    return bass * (1 - low) + mid * low * (1 - high) + treble * high;
  }

  private shape(frame: number, count: number): Float32Array {
    return remember(this.shapes, `${count}:${frame}`, () => {
      const { low, high } = this.settings;
      const spectrum = this.spectrum(frame);
      const ratio = high / low;
      return Float32Array.from({ length: count }, (_, i) => {
        const [from, to] = [low * ratio ** (i / count), low * ratio ** ((i + 1) / count)];
        return clamp(this.strength(spectrum, from, to) * this.sensitivity(Math.sqrt(from * to)));
      });
    });
  }

  private energy(frame: number): Energy {
    return remember(this.energies, frame, () => {
      const spectrum = this.spectrum(frame);
      const mean = ([from, to]: readonly [number, number]) => {
        const steps = 8;
        let sum = 0;
        for (let i = 0; i < steps; i++) sum += this.strength(spectrum, from * (to / from) ** (i / steps), from * (to / from) ** ((i + 1) / steps)) ** 2;
        return Math.sqrt(sum / steps);
      };
      const { settings } = this;
      const [bass, mid, treble] = [clamp(mean(RANGES.bass) * settings.bass), clamp(mean(RANGES.mid) * settings.mid), clamp(mean(RANGES.treble) * settings.treble)];
      return { bass, mid, treble, level: clamp(bass * 0.45 + mid * 0.4 + treble * 0.25) };
    });
  }

  private kick(frame: number): number {
    const steps = Math.ceil(KICK_SECONDS * this.fps);
    let before = 0;
    for (let ago = 1; ago <= steps; ago++) before += this.energy(frame - ago).bass;
    return clamp((this.energy(frame).bass - before / steps) * 2.2);
  }

  private wave(frame: number, count: number, seconds: number): Float32Array {
    const length = Math.max(count, Math.round(seconds * this.rate));
    // As much again to look for a good place to start.
    const samples = new Float32Array(length * 2);
    this.read(Math.round((frame / this.fps) * this.rate) - length, samples);
    let start = Math.floor(length / 2);
    for (let i = 1; i < length; i++) {
      if ((samples[i - 1] as number) <= 0 && (samples[i] as number) > 0) {
        start = i;
        break;
      }
    }
    return Float32Array.from({ length: count }, (_, i) => samples[start + Math.floor((i / count) * length)] as number);
  }

  private peak(index: number, perSecond: number): number {
    return remember(this.peaks, `${perSecond}:${index}`, () => {
      const from = Math.round((index / perSecond) * this.rate);
      const samples = new Float32Array(Math.max(1, Math.round(this.rate / perSecond)));
      this.read(from, samples);
      let highest = 0;
      for (const sample of samples) highest = Math.max(highest, Math.abs(sample));
      return Math.min(1, highest);
    });
  }
}
