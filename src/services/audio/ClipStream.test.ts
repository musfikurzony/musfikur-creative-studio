import { expect, it } from 'vitest';
import { PLAIN_SOUND } from '@/core/timeline/timeline';
import { micros } from '@/core/time/micros';
import { ClipStream } from './ClipStream';
import type { AudioReader } from './openAudio';

const S = 1_000_000;

/** A two-second sound that is different at every moment, delivered in uneven blocks. */
function sweep(sampleRate: number): AudioReader {
  const data = Float32Array.from({ length: sampleRate * 2 }, (_, i) => {
    const t = i / sampleRate;
    return 0.5 * Math.sin(2 * Math.PI * (200 * t + 900 * t * t));
  });
  return {
    sampleRate,
    channelCount: 1,
    duration: 2,
    close: () => undefined,
    async *read(start) {
      for (let i = Math.round(start * sampleRate); i < data.length; i += 1152) yield [data.slice(i, i + 1152)];
    },
  };
}

const clip = { duration: micros(2 * S), sourceStart: micros(0), fadeIn: micros(0), fadeOut: micros(0), reversed: false, ...PLAIN_SOUND };

type Source = Omit<typeof clip, 'keepPitch'> & { keepPitch: boolean };

async function render(reader: AudioReader, source: Source, rate: number, offset = 0, frames = Math.round((source.duration / 1e6 - offset) * rate)) {
  const stream = new ClipStream(reader, source, offset, frames, rate);
  const samples: number[] = [];
  for (let block = await stream.next(); block; block = await stream.next()) samples.push(...(block[0] as Float32Array));
  return samples;
}

const worst = (a: number[], b: number[]) => a.reduce((max, value, i) => Math.max(max, Math.abs(value - (b[i] as number))), 0);

it.each([
  [44_100, 48_000],
  [48_000, 48_000],
  [48_000, 44_100],
  [96_000, 44_100],
  [22_050, 48_000],
])('a split at any point is inaudible, from %d Hz to %d Hz', async (from, to) => {
  for (const reversed of [false, true]) {
    const whole = await render(sweep(from), { ...clip, reversed }, to);
    expect(whole).toHaveLength(2 * to);
    const cut = 777_123;
    const cutFrame = Math.round((cut / 1e6) * to);
    const first = { ...clip, reversed, duration: micros(cut), sourceStart: micros(reversed ? 2 * S - cut : 0) };
    const second = { ...clip, reversed, duration: micros(2 * S - cut), sourceStart: micros(reversed ? 0 : cut) };
    // The first frame of the second clip lies on the output's grid, not exactly at the cut.
    const pieces = [
      ...(await render(sweep(from), first, to, 0, cutFrame)),
      ...(await render(sweep(from), second, to, cutFrame / to - cut / 1e6, 2 * to - cutFrame)),
    ];
    expect(pieces).toHaveLength(whole.length);
    expect(worst(pieces, whole)).toBeLessThan(1e-4);
  }
});

it('plays backwards', async () => {
  const forwards = await render(sweep(48_000), clip, 48_000);
  const backwards = await render(sweep(48_000), { ...clip, reversed: true }, 48_000);
  // A clip covers the time up to its end, so turned around, everything lies one sample later.
  expect(worst(backwards.slice(1), forwards.toReversed().slice(0, -1))).toBeLessThan(1e-6);
});

it('fades, also when starting in the middle', async () => {
  const plain = await render(sweep(48_000), clip, 48_000);
  const faded = { ...clip, fadeIn: micros(S), fadeOut: micros(S / 2) };
  const all = await render(sweep(48_000), faded, 48_000);
  expect(all[0]).toBe(0);
  expect(all[24_000]).toBeCloseTo((plain[24_000] as number) * Math.SQRT1_2, 5);
  expect(all[60_000]).toBe(plain[60_000]);
  expect(all[84_000]).toBeCloseTo((plain[84_000] as number) * Math.SQRT1_2, 5);
  expect(worst(await render(sweep(48_000), faded, 48_000, 0.3), all.slice(14_400))).toBeLessThan(1e-6);
});

/** A steady tone, long enough to measure. */
const tone = (sampleRate: number, hz: number, seconds = 4): AudioReader => ({
  ...sweep(sampleRate),
  duration: seconds,
  async *read(start) {
    for (let i = Math.round(start * sampleRate); i < seconds * sampleRate; i += 1000) {
      yield [Float32Array.from({ length: Math.min(1000, seconds * sampleRate - i) }, (_, n) => 0.5 * Math.sin((2 * Math.PI * hz * (i + n)) / sampleRate))];
    }
  },
});
/** Counts waves between the first and last upward crossing of zero. */
function frequency(samples: number[], rate: number) {
  const crossings: number[] = [];
  for (let i = 1; i < samples.length; i++) {
    const [a, b] = [samples[i - 1] as number, samples[i] as number];
    if (a < 0 && b >= 0) crossings.push(i - b / (b - a));
  }
  return ((crossings.length - 1) * rate) / ((crossings.at(-1) as number) - (crossings[0] as number));
}

it.each([
  { speed: 2, keepPitch: false, pitch: 0, hz: 880 },
  { speed: 2, keepPitch: true, pitch: 0, hz: 440 },
  { speed: 0.5, keepPitch: true, pitch: 0, hz: 440 },
  { speed: 1, keepPitch: true, pitch: 12, hz: 880 },
  { speed: 1, keepPitch: true, pitch: -5, hz: 329.63 },
  { speed: 1.37, keepPitch: true, pitch: 3, hz: 523.25 },
])('speed $speed, keep pitch $keepPitch and $pitch semitones give $hz Hz', async ({ hz, ...sound }) => {
  for (const reversed of [false, true]) {
    const duration = micros((3 * S) / sound.speed);
    const samples = await render(tone(44_100, 440), { ...clip, ...sound, reversed, duration }, 48_000);
    expect(samples).toHaveLength(Math.round((duration / 1e6) * 48_000));
    expect(Math.abs(frequency(samples.slice(4800, -4800), 48_000) - hz) / hz).toBeLessThan(0.004);
    // Even in level and without clicks.
    const middle = samples.slice(4800, -4800);
    expect(middle.reduce((max, value) => Math.max(max, Math.abs(value)), 0)).toBeLessThan(0.53);
    expect(worst(middle.slice(1), middle)).toBeLessThan((0.5 * 2 * Math.PI * hz * 1.15) / 48_000);
  }
});

it('a split is inaudible in a clip with changed speed', async () => {
  const fast = { ...clip, speed: 1.3, keepPitch: false, duration: micros((2 * S) / 1.3) };
  const whole = await render(sweep(44_100), fast, 48_000);
  const cut = 600_000;
  const frame = Math.round((cut / 1e6) * 48_000);
  const second = { ...fast, duration: micros(fast.duration - cut), sourceStart: micros(cut * 1.3) };
  expect(worst(await render(sweep(44_100), second, 48_000, frame / 48_000 - cut / 1e6, 20_000), whole.slice(frame))).toBeLessThan(2e-3);
});

it('applies the level of the clip', async () => {
  const plain = await render(sweep(48_000), clip, 48_000);
  const quiet = await render(sweep(48_000), { ...clip, gain: -20 }, 48_000);
  expect(worst(quiet, plain.map((value) => value / 10))).toBeLessThan(1e-6);
});
