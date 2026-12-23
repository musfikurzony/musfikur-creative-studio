/** Remembers the last samples of one channel and can read between them. */
export class DelayLine {
  private readonly data: Float32Array;
  private index = 0;

  constructor(maxSamples: number) {
    this.data = new Float32Array(Math.ceil(maxSamples) + 4);
  }

  write(value: number): void {
    this.index = this.index + 1 === this.data.length ? 0 : this.index + 1;
    this.data[this.index] = value;
  }

  /** The value written `delay` samples before the latest one. */
  read(delay: number): number {
    const whole = Math.floor(delay);
    const part = delay - whole;
    const { length } = this.data;
    let at = this.index - whole;
    if (at < 0) at += length;
    const value = this.data[at] as number;
    return part === 0 ? value : value + part * ((this.data[at === 0 ? length - 1 : at - 1] as number) - value);
  }
}
