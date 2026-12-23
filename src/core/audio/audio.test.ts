import { describe, expect, it } from 'vitest';
import { StreamResampler } from './resampler';
import { buildWaveform, readPeaks, SAMPLES_PER_PEAK, WaveformBuilder } from './waveform';

const sine = (frequency: number, rate: number, frames: number) =>
  Float32Array.from({ length: frames }, (_, i) => Math.sin((2 * Math.PI * frequency * i) / rate));

function resample(input: Float32Array, from: number, to: number, blockSizes: number[]) {
  const resampler = new StreamResampler(from, to, 1);
  const output: number[] = [];
  for (let start = 0, n = 0; start < input.length; n++) {
    const size = blockSizes[n % blockSizes.length] as number;
    output.push(...(resampler.process([input.subarray(start, start + size)])[0] as Float32Array));
    start += size;
  }
  output.push(...(resampler.flush()[0] as Float32Array));
  return output;
}

describe('StreamResampler', () => {
  it.each([
    [44_100, 48_000],
    [48_000, 44_100],
    [22_050, 48_000],
    [96_000, 48_000],
  ])('converts %d Hz to %d Hz at the right length, pitch and position', (from, to) => {
    const output = resample(sine(440, from, from), from, to, [1152]);
    expect(Math.abs(output.length - to)).toBeLessThanOrEqual(1);
    const ideal = sine(440, to, output.length);
    // The very edges blend with the silence around the sound.
    for (let i = 200; i < output.length - 200; i++) expect(Math.abs((output[i] as number) - (ideal[i] as number))).toBeLessThan(0.001);
  });

  it('gives the same result however the input is divided, so blocks join without clicks', () => {
    const input = sine(1000, 44_100, 20_000);
    expect(resample(input, 44_100, 48_000, [1, 7, 1152, 333])).toEqual(resample(input, 44_100, 48_000, [20_000]));
  });

  it('removes tones that are too high for the new rate', () => {
    const output = resample(sine(30_000, 96_000, 20_000), 96_000, 44_100, [4096]).slice(200, -200);
    expect(Math.max(...output.map(Math.abs))).toBeLessThan(0.001);
  });

  it('passes audio through untouched when the rates match', () => {
    const input = sine(440, 48_000, 5000);
    expect(resample(input, 48_000, 48_000, [999])).toEqual(Array.from(input));
  });
});

describe('waveform', () => {
  const build = (samples: Float32Array, blockSize: number) => {
    const builder = new WaveformBuilder(1000, 1, 10);
    for (let i = 0; i < samples.length; i += blockSize) builder.add([samples.subarray(i, i + blockSize)]);
    return builder.finish();
  };

  it('does not depend on block sizes and grows past the expected length', () => {
    const samples = sine(3, 1000, 5000);
    const data = build(samples, 5000);
    expect(data.peaks[0]).toHaveLength(Math.ceil(5000 / SAMPLES_PER_PEAK) * 2);
    expect(build(samples, 37)).toEqual(data);
  });

  it('keeps a single loud sample visible at every zoom level', () => {
    const samples = new Float32Array(2_000_000);
    samples[1_234_567] = 1;
    const waveform = buildWaveform(build(samples, 65_536));
    expect(waveform.levels.length).toBeGreaterThan(2);
    for (const columns of [10, 100, 1000, 10_000]) {
      const peaks = readPeaks(waveform, 0, 0, 2000 / columns, columns);
      const loud = Math.floor((1_234_567 / 2_000_000) * columns);
      expect(peaks[loud * 2 + 1]).toBe(1);
      expect(peaks[Math.max(0, loud - 3) * 2 + 1]).toBe(0);
    }
  });

  it('is silent past the end', () => {
    const waveform = buildWaveform(build(new Float32Array(1000).fill(0.5), 1000));
    const peaks = readPeaks(waveform, 0, 0, 0.5, 4);
    expect(peaks[1]).toBeCloseTo(0.5, 1);
    // The third column still touches the last, partly filled peak.
    expect([...peaks.slice(6)]).toEqual([0, 0]);
  });
});
