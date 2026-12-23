/**
 * A waveform is a summary of a sound: the lowest and highest sample of every 128, for each channel.
 * Coarser levels are derived from it, so drawing takes the same time however long the sound is.
 */
export const SAMPLES_PER_PEAK = 128;
const LEVEL_FACTOR = 4;

/** What is stored. `peaks` holds low, high, low, high… scaled to -127…127, one array per channel. */
export interface WaveformData {
  version: 1;
  sampleRate: number;
  peaks: Int8Array<ArrayBuffer>[];
}

export interface Waveform {
  sampleRate: number;
  levels: { samplesPerPeak: number; peaks: Int8Array[] }[];
}

/** Collects peaks from blocks that arrive in order. */
export class WaveformBuilder {
  private channels: Int8Array<ArrayBuffer>[] = [];
  private low: number[] = [];
  private high: number[] = [];
  private inPeak = 0;
  private count = 0;
  private readonly sampleRate: number;

  constructor(sampleRate: number, channelCount: number, expectedFrames: number) {
    this.sampleRate = sampleRate;
    const capacity = Math.ceil(Math.max(0, expectedFrames) / SAMPLES_PER_PEAK) * 2 + 2;
    for (let channel = 0; channel < channelCount; channel++) this.channels.push(new Int8Array(capacity));
    this.reset();
  }

  add(block: readonly Float32Array[]): void {
    const frames = block[0]?.length ?? 0;
    for (let start = 0; start < frames; ) {
      const end = Math.min(frames, start + SAMPLES_PER_PEAK - this.inPeak);
      this.channels.forEach((_, channel) => {
        const samples = block[channel] ?? block[0];
        if (!samples) return;
        let low = this.low[channel] as number;
        let high = this.high[channel] as number;
        for (let i = start; i < end; i++) {
          const sample = samples[i] as number;
          if (sample < low) low = sample;
          if (sample > high) high = sample;
        }
        this.low[channel] = low;
        this.high[channel] = high;
      });
      this.inPeak += end - start;
      start = end;
      if (this.inPeak === SAMPLES_PER_PEAK) this.closePeak();
    }
  }

  finish(): WaveformData {
    if (this.inPeak > 0) this.closePeak();
    return { version: 1, sampleRate: this.sampleRate, peaks: this.channels.map((peaks) => peaks.slice(0, this.count * 2)) };
  }

  private closePeak() {
    this.channels = this.channels.map((peaks, channel) => {
      let target = peaks;
      if (this.count * 2 + 2 > target.length) {
        target = new Int8Array(peaks.length * 2);
        target.set(peaks);
      }
      target[this.count * 2] = toByte(this.low[channel] as number);
      target[this.count * 2 + 1] = toByte(this.high[channel] as number);
      return target;
    });
    this.count += 1;
    this.reset();
  }

  private reset() {
    this.inPeak = 0;
    this.low = this.channels.map(() => Infinity);
    this.high = this.channels.map(() => -Infinity);
  }
}

const toByte = (sample: number) => Math.round(Math.max(-1, Math.min(1, sample)) * 127);

export function buildWaveform({ sampleRate, peaks }: WaveformData): Waveform {
  const levels = [{ samplesPerPeak: SAMPLES_PER_PEAK, peaks: peaks as Int8Array[] }];
  for (;;) {
    const last = levels[levels.length - 1] as Waveform['levels'][number];
    if ((last.peaks[0]?.length ?? 0) <= 2 * 1024) return { sampleRate, levels };
    levels.push({ samplesPerPeak: last.samplesPerPeak * LEVEL_FACTOR, peaks: last.peaks.map(reduce) });
  }
}

function reduce(peaks: Int8Array): Int8Array {
  const result = new Int8Array(Math.ceil(peaks.length / 2 / LEVEL_FACTOR) * 2);
  for (let i = 0; i < result.length; i += 2) {
    let low = 127;
    let high = -127;
    const end = Math.min(peaks.length, (i + 2) * LEVEL_FACTOR);
    for (let j = i * LEVEL_FACTOR; j < end; j += 2) {
      low = Math.min(low, peaks[j] as number);
      high = Math.max(high, peaks[j + 1] as number);
    }
    result[i] = low;
    result[i + 1] = high;
  }
  return result;
}

/**
 * The lowest and highest value (-1…1) under each of `count` columns, as low, high, low, high…
 * Columns past the end of the sound are 0.
 */
export function readPeaks(waveform: Waveform, channel: number, startSeconds: number, secondsPerColumn: number, count: number): Float32Array {
  const result = new Float32Array(count * 2);
  const framesPerColumn = secondsPerColumn * waveform.sampleRate;
  const level = waveform.levels.findLast((l) => l.samplesPerPeak <= framesPerColumn) ?? waveform.levels[0];
  const peaks = level?.peaks[channel];
  if (!level || !peaks) return result;
  const total = peaks.length / 2;
  const perColumn = framesPerColumn / level.samplesPerPeak;
  const start = (startSeconds * waveform.sampleRate) / level.samplesPerPeak;
  for (let column = 0; column < count; column++) {
    const from = Math.max(0, Math.floor(start + column * perColumn));
    const to = Math.min(total, Math.max(from + 1, Math.ceil(start + (column + 1) * perColumn)));
    if (from >= to) continue;
    let low = 127;
    let high = -127;
    for (let i = from; i < to; i++) {
      low = Math.min(low, peaks[i * 2] as number);
      high = Math.max(high, peaks[i * 2 + 1] as number);
    }
    result[column * 2] = low / 127;
    result[column * 2 + 1] = high / 127;
  }
  return result;
}
