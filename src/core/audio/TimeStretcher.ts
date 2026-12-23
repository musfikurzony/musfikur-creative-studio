/**
 * Makes sound longer or shorter without changing its pitch (WSOLA).
 *
 * Short grains are taken from the sound faster or slower than they are played. Each one is moved by a few
 * milliseconds to where it best matches the wave that is already playing, then blended in.
 */
export class TimeStretcher {
  private readonly ratio: number;
  private readonly grain: number;
  private readonly search: number;
  private pending: Float32Array[];
  /** Index in the whole input of the first pending sample. */
  private offset = 0;
  /** Where the sound that is playing now would continue. */
  private following = 0;
  private count = 0;

  /** `ratio` is how many input samples become one output sample: 2 is twice as fast. */
  constructor(ratio: number, channels: number, sampleRate: number) {
    this.ratio = ratio;
    this.grain = Math.round(0.022 * sampleRate);
    this.search = Math.round(0.011 * sampleRate);
    this.pending = Array.from({ length: channels }, () => new Float32Array(0));
  }

  /** How much input is needed beyond the wanted output times the ratio. */
  get extra(): number {
    return this.grain * 2 + this.search * 2;
  }

  process(block: readonly Float32Array[]): Float32Array[] {
    this.pending = this.pending.map((old, channel) => {
      const added = block[channel] as Float32Array;
      const joined = new Float32Array(old.length + added.length);
      joined.set(old);
      joined.set(added, old.length);
      return joined;
    });
    const pieces: Float32Array[][] = [];
    const { grain, search } = this;
    for (;;) {
      const end = this.offset + (this.pending[0]?.length ?? 0);
      const nominal = Math.round(this.count * grain * this.ratio);
      if (Math.max(nominal + search, this.following) + grain > end) break;
      const start = this.count === 0 ? 0 : this.bestStart(nominal);
      const old = this.following - this.offset;
      const next = start - this.offset;
      pieces.push(
        this.pending.map((data) => {
          const out = data.slice(next, next + grain);
          if (this.count > 0) {
            for (let i = 0; i < grain; i++) {
              const blend = 0.5 - 0.5 * Math.cos((Math.PI * (i + 0.5)) / grain);
              out[i] = (out[i] as number) * blend + (data[old + i] as number) * (1 - blend);
            }
          }
          return out;
        }),
      );
      this.following = start + grain;
      this.count += 1;
      const keepFrom = Math.min(this.following, Math.round(this.count * grain * this.ratio) - search);
      const used = Math.max(0, Math.min(end, keepFrom) - this.offset);
      this.pending = this.pending.map((data) => data.slice(used));
      this.offset += used;
    }
    return this.pending.map((_, channel) => {
      const out = new Float32Array(pieces.length * grain);
      pieces.forEach((piece, index) => out.set(piece[channel] as Float32Array, index * grain));
      return out;
    });
  }

  private bestStart(nominal: number): number {
    const [low, high] = [Math.max(this.offset, nominal - this.search), nominal + this.search];
    let best = nominal;
    let bestScore = -Infinity;
    const scan = (from: number, to: number, move: number, stride: number) => {
      for (let start = from; start <= to; start += move) {
        const score = this.likeness(start, stride);
        if (score > bestScore) [best, bestScore] = [start, score];
      }
    };
    scan(low, high, 6, 4);
    const rough = best;
    bestScore = -Infinity;
    scan(Math.max(low, rough - 6), Math.min(high, rough + 6), 1, 2);
    return best;
  }

  /** How well the sound at `start` matches what would have come next. */
  private likeness(start: number, stride: number): number {
    const a = start - this.offset;
    const b = this.following - this.offset;
    let product = 0;
    let energy = 1e-9;
    for (const data of this.pending) {
      for (let i = 0; i < this.grain; i += stride) {
        const value = data[a + i] as number;
        product += value * (data[b + i] as number);
        energy += value * value;
      }
    }
    return product / Math.sqrt(energy);
  }
}
