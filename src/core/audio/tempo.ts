import { Fft, hann } from '../dsp/fft';

const SIZE = 1024;
const BANDS = 24;
const REACTS = 0.7;

/** Follows how suddenly the sound changes. Beats show up as peaks. */
export class OnsetTracker {
  readonly framesPerSecond: number;
  private readonly fft = new Fft(SIZE);
  private readonly window = hann(SIZE);
  private readonly input = new Float64Array(SIZE);
  private readonly divide: number;
  private filled = 0;
  private sum = 0;
  private summed = 0;
  private previous = new Float64Array(BANDS);
  private readonly strengths: number[] = [];

  constructor(sampleRate: number) {
    // Half the rate is enough to find beats and takes half the work.
    this.divide = Math.max(1, Math.round(sampleRate / 22_050));
    this.framesPerSecond = sampleRate / this.divide / (SIZE / 4);
  }

  add(left: Float32Array, right: Float32Array): void {
    for (let i = 0; i < left.length; i++) {
      this.sum += (left[i] as number) + (right[i] as number);
      if (++this.summed < this.divide) continue;
      this.input[this.filled++] = this.sum / (2 * this.divide);
      this.sum = 0;
      this.summed = 0;
      if (this.filled < SIZE) continue;
      this.measure();
      this.input.copyWithin(0, SIZE / 4);
      this.filled = SIZE - SIZE / 4;
    }
  }

  /** The moment of a step. A new sound changes the measurement most when it is a good part inside the window. */
  secondsAt(step: number): number {
    return (step + REACTS * 4) / this.framesPerSecond;
  }

  finish(): number[] {
    return this.strengths;
  }

  private measure() {
    const re = this.input.map((value, i) => value * (this.window[i] as number));
    const im = new Float64Array(SIZE);
    this.fft.transform(re, im);
    const now = new Float64Array(BANDS);
    let rise = 0;
    for (let band = 0; band < BANDS; band++) {
      const from = Math.floor(2 * (SIZE / 4) ** (band / BANDS));
      const to = Math.max(from + 1, Math.floor(2 * (SIZE / 4) ** ((band + 1) / BANDS)));
      let power = 0;
      for (let bin = from; bin < to; bin++) power += (re[bin] as number) ** 2 + (im[bin] as number) ** 2;
      now[band] = Math.log1p(1000 * Math.sqrt(power / (to - from)) / SIZE);
      rise += Math.max(0, (now[band] as number) - (this.previous[band] as number));
    }
    this.previous = now;
    this.strengths.push(rise);
  }
}

const [SLOWEST, FASTEST] = [55, 210];

/** The number of beats per minute that best explains the onsets, or null when nothing repeats steadily. */
export function estimateTempo(onsets: readonly number[], framesPerSecond: number): number | null {
  // The first moments compare sound with nothing.
  const values = onsets.slice(4, 4 + Math.round(framesPerSecond * 180));
  if (values.length < framesPerSecond * 4) return null;
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const centred = values.map((value) => value - mean);
  const energy = centred.reduce((sum, value) => sum + value * value, 0) / centred.length;
  if (energy < 1e-3) return null;
  const likeness = (lag: number) => {
    const whole = Math.floor(lag);
    const part = lag - whole;
    let sum = 0;
    const count = centred.length - whole - 1;
    for (let i = 0; i < count; i++) sum += (centred[i] as number) * ((centred[i + whole] as number) * (1 - part) + (centred[i + whole + 1] as number) * part);
    return sum / count / energy;
  };
  let best = { tempo: 0, score: 0, plain: 0 };
  for (let tempo = SLOWEST; tempo <= FASTEST; tempo += 0.5) {
    const lag = (60 / tempo) * framesPerSecond;
    if (lag * 4 > centred.length) continue;
    const plain = (likeness(lag) + likeness(lag * 2) + likeness(lag * 4)) / 3;
    // Half and double tempo fit equally well. People tap closest to 120.
    const score = plain * Math.exp(-0.5 * (Math.log2(tempo / 120) / 0.9) ** 2);
    if (score > best.score) best = { tempo, score, plain };
  }
  return best.plain > 0.15 ? Math.round(best.tempo) : null;
}
