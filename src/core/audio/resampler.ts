/**
 * Converts a continuous stream of audio from one sample rate to another.
 *
 * Browsers can resample an AudioBuffer themselves, but they treat every buffer separately, which
 * leaves faint clicks where two buffers meet. This keeps its state between blocks, so any number of
 * blocks gives exactly the same result as one long one.
 *
 * Method: windowed sinc, with one precomputed filter per output phase.
 */
const ZERO_CROSSINGS = 16;

/** Input samples to feed before the first one wanted. Enough for converting from four times the output rate. */
export const WARM_UP = 128;

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

export class StreamResampler {
  private readonly step: number;
  private readonly phases: number;
  private readonly halfWidth: number;
  private readonly filters: Float32Array;
  private pending: Float32Array[];
  /** Position of the next output sample, in units of 1/phases input samples from the start of `pending`. */
  private position: number;

  /**
   * The first output sample lies `skip` input samples after the first one fed in, which need not be a whole
   * number. What comes before it only warms up the filter: feed at least WARM_UP samples to start mid-sound.
   */
  constructor(from: number, to: number, channels: number, skip = 0) {
    const divisor = gcd(from, to);
    this.step = from / divisor;
    this.phases = to / divisor;
    // Below the lower of the two rates' limits, so nothing folds back as a false tone.
    const cutoff = Math.min(1, to / from) * (from === to ? 1 : 0.95);
    this.halfWidth = from === to ? 0 : Math.ceil(ZERO_CROSSINGS / cutoff);
    this.filters = from === to ? new Float32Array([1]) : buildFilters(this.phases, this.halfWidth, cutoff);
    // Silence before the first sample, so the filter has something to reach back into.
    const lead = Math.max(0, this.halfWidth - 1);
    this.pending = Array.from({ length: channels }, () => new Float32Array(lead));
    // The tiny offset keeps a value on the edge between two phases from rounding differently each time.
    this.position = lead * this.phases + Math.max(0, Math.round(skip * this.phases - 1e-4));
  }

  /** Feeds a block in and returns whatever output is ready. */
  process(block: readonly Float32Array[]): Float32Array[] {
    this.pending = this.pending.map((old, channel) => {
      const added = block[channel] ?? new Float32Array(block[0]?.length ?? 0);
      const joined = new Float32Array(old.length + added.length);
      joined.set(old);
      joined.set(added, old.length);
      return joined;
    });
    return this.drain();
  }

  /** Call once after the last block to get the final samples. */
  flush(): Float32Array[] {
    return this.process(this.pending.map(() => new Float32Array(this.halfWidth)));
  }

  private drain(): Float32Array[] {
    const { step, phases, halfWidth, filters } = this;
    const length = this.pending[0]?.length ?? 0;
    const taps = Math.max(1, halfWidth * 2);
    const lead = Math.max(0, halfWidth - 1);
    // The last input sample a filter centred on `position` may touch must be available.
    const limit = (length - halfWidth) * phases;
    const count = Math.max(0, Math.ceil((limit - this.position) / step));

    const output = this.pending.map((input) => {
      const result = new Float32Array(count);
      let position = this.position;
      for (let i = 0; i < count; i++, position += step) {
        const phase = position % phases;
        const first = (position - phase) / phases - lead;
        const filter = phase * taps;
        let sum = 0;
        for (let tap = 0; tap < taps; tap++) sum += (input[first + tap] as number) * (filters[filter + tap] as number);
        result[i] = sum;
      }
      return result;
    });

    this.position += count * step;
    const used = Math.min(length, Math.max(0, Math.floor(this.position / phases) - lead));
    if (used > 0) {
      this.pending = this.pending.map((input) => input.slice(used));
      this.position -= used * phases;
    }
    return output;
  }
}

function buildFilters(phases: number, halfWidth: number, cutoff: number): Float32Array {
  const taps = halfWidth * 2;
  const filters = new Float32Array(phases * taps);
  for (let phase = 0; phase < phases; phase++) {
    let sum = 0;
    for (let tap = 0; tap < taps; tap++) {
      const distance = tap - (halfWidth - 1) - phase / phases;
      const x = Math.PI * distance * cutoff;
      const sinc = x === 0 ? 1 : Math.sin(x) / x;
      const window = Math.abs(distance) >= halfWidth ? 0 : blackman(distance / halfWidth);
      const value = sinc * window;
      filters[phase * taps + tap] = value;
      sum += value;
    }
    // Every phase passes a constant level unchanged.
    for (let tap = 0; tap < taps; tap++) filters[phase * taps + tap] = (filters[phase * taps + tap] as number) / sum;
  }
  return filters;
}

const blackman = (x: number) => 0.42 + 0.5 * Math.cos(Math.PI * x) + 0.08 * Math.cos(2 * Math.PI * x);
