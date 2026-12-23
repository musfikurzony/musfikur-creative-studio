import type { ReadSamples } from '@/core/visualizer/sound';

/** Long enough that reading keeps up easily, short enough that a jump is not felt. */
const SECONDS = 4;
/** About 9 MB at 48000 Hz. */
const MOST_KEPT = 12;

export type LoadSamples = (range: { start: number; end: number }) => Promise<Float32Array>;

/** The sound of a project as samples in memory, only around the moment where it is needed. */
export class SoundParts {
  private readonly load: LoadSamples;
  private readonly rate: number;
  /** In samples. Nothing is heard after this. */
  private readonly end: number;
  private readonly size: number;
  private readonly parts = new Map<number, Float32Array>();
  private readonly loading = new Map<number, Promise<void>>();
  private closed = false;
  error: unknown;

  constructor(load: LoadSamples, sampleRate: number, endMicros: number) {
    this.load = load;
    this.rate = sampleRate;
    this.end = Math.ceil((endMicros / 1e6) * sampleRate);
    this.size = SECONDS * sampleRate;
  }

  /** Times in seconds. */
  private indexes(from: number, to: number): number[] {
    const [first, last] = [Math.max(0, Math.floor((from * this.rate) / this.size)), Math.floor((Math.min(to * this.rate, this.end - 1)) / this.size)];
    return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => first + i);
  }

  has = (from: number, to: number): boolean => this.indexes(from, to).every((index) => this.parts.has(index));

  /** Asks for what is missing, one part at a time, so that dragging the playhead does not pile up work. Call it again later. */
  prepare(from: number, to: number): void {
    if (this.loading.size > 0 || this.error) return;
    const index = this.indexes(from, to).find((i) => !this.parts.has(i));
    if (index !== undefined) this.fetch(index).catch(() => undefined);
  }

  async whenReady(from: number, to: number): Promise<void> {
    for (const index of this.indexes(from, to)) if (!this.parts.has(index)) await this.fetch(index);
  }

  private fetch(index: number): Promise<void> {
    let task = this.loading.get(index);
    if (!task) {
      const start = index * SECONDS * 1e6;
      task = this.load({ start, end: start + SECONDS * 1e6 })
        .then(
          (samples) => {
            if (this.closed) return;
            this.parts.set(index, samples);
            // What is furthest away is not needed soon.
            const far = [...this.parts.keys()].sort((a, b) => Math.abs(b - index) - Math.abs(a - index));
            for (const other of far.slice(0, Math.max(0, this.parts.size - MOST_KEPT))) this.parts.delete(other);
          },
          (error: unknown) => {
            this.error = error;
            throw error;
          },
        )
        .finally(() => this.loading.delete(index));
      this.loading.set(index, task);
    }
    return task;
  }

  read: ReadSamples = (from, target) => {
    target.fill(0);
    const to = from + target.length;
    for (let index = Math.max(0, Math.floor(from / this.size)); index * this.size < to; index++) {
      const part = this.parts.get(index);
      if (!part) continue;
      const start = index * this.size;
      const [first, last] = [Math.max(from, start), Math.min(to, start + part.length)];
      if (last > first) target.set(part.subarray(first - start, last - start), first - from);
    }
  };

  close(): void {
    this.closed = true;
    this.parts.clear();
  }
}
