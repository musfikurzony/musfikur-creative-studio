/**
 * Reads a stream at any speed, such as 1.37 input samples per output sample. Like a tape, faster is also higher.
 *
 * StreamResampler is exact but only suits simple ratios of sample rates. This one works between a fixed set of
 * filters, with errors far below what can be heard.
 */
const PHASES = 512;
const ZERO_CROSSINGS = 16;

export class VarispeedResampler {
  private readonly step: number;
  private readonly halfWidth: number;
  private readonly filters: Float32Array;
  private pending: Float32Array[];
  private position: number;

  /** `skip` is where the first output sample lies, in input samples after the first one fed in. */
  constructor(step: number, channels: number, skip: number) {
    this.step = step;
    const cutoff = Math.min(1, 1 / step) * 0.95;
    this.halfWidth = VarispeedResampler.reach(step);
    const taps = this.halfWidth * 2;
    this.filters = new Float32Array((PHASES + 1) * taps);
    for (let phase = 0; phase <= PHASES; phase++) {
      let sum = 0;
      for (let tap = 0; tap < taps; tap++) {
        const distance = tap - (this.halfWidth - 1) - phase / PHASES;
        const x = Math.PI * distance * cutoff;
        const y = Math.min(1, Math.abs(distance) / this.halfWidth);
        const window = 0.42 + 0.5 * Math.cos(Math.PI * y) + 0.08 * Math.cos(2 * Math.PI * y);
        const value = (x === 0 ? 1 : Math.sin(x) / x) * window;
        this.filters[phase * taps + tap] = value;
        sum += value;
      }
      for (let tap = 0; tap < taps; tap++) this.filters[phase * taps + tap] = (this.filters[phase * taps + tap] as number) / sum;
    }
    this.pending = Array.from({ length: channels }, () => new Float32Array(this.halfWidth - 1));
    this.position = this.halfWidth - 1 + skip;
  }

  /** How many input samples on either side affect one output sample. */
  static reach(step: number): number {
    return Math.ceil(ZERO_CROSSINGS * Math.max(1, step) * 1.06);
  }

  process(block: readonly Float32Array[]): Float32Array[] {
    this.pending = this.pending.map((old, channel) => {
      const added = block[channel] as Float32Array;
      const joined = new Float32Array(old.length + added.length);
      joined.set(old);
      joined.set(added, old.length);
      return joined;
    });
    const { step, halfWidth, filters, position } = this;
    const taps = halfWidth * 2;
    const length = this.pending[0]?.length ?? 0;
    const count = Math.max(0, Math.ceil((length - halfWidth - position) / step));
    const output = this.pending.map((input) => {
      const result = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        const at = position + i * step;
        const whole = Math.floor(at);
        const exact = (at - whole) * PHASES;
        const phase = Math.floor(exact);
        const part = exact - phase;
        const first = whole - (halfWidth - 1);
        const filter = phase * taps;
        let low = 0;
        let high = 0;
        for (let tap = 0; tap < taps; tap++) {
          const sample = input[first + tap] as number;
          low += sample * (filters[filter + tap] as number);
          high += sample * (filters[filter + taps + tap] as number);
        }
        result[i] = low + (high - low) * part;
      }
      return result;
    });
    this.position += count * step;
    const used = Math.min(length, Math.max(0, Math.floor(this.position) - (halfWidth - 1)));
    this.pending = this.pending.map((input) => input.slice(used));
    this.position -= used;
    return output;
  }
}
