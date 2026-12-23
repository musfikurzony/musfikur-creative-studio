import { describe, expect, it } from 'vitest';
import { EffectChain, chainLatency } from './EffectChain';
import { NoiseProfiler } from './effects/noiseReduction';
import { EFFECTS, findEffect, resolveParams } from './registry';
import type { Params } from './types';

const RATE = 48_000;
type Sound = (seconds: number) => number;
const sine = (hz: number, level = 0.5): Sound => (t) => level * Math.sin(2 * Math.PI * hz * t);

function run(type: string, params: Params, left: Sound, right: Sound = left, seconds = 1, blockSize = 128) {
  const effects = [{ id: 'e', type, enabled: true, params }];
  const chain = new EffectChain(RATE);
  chain.update(effects);
  const make = (sound: Sound) => Float32Array.from({ length: seconds * RATE }, (_, i) => sound(i / RATE));
  const channels = [make(left), make(right)] as const;
  for (let at = 0; at < channels[0].length; at += blockSize) {
    chain.process(channels[0].subarray(at, at + blockSize), channels[1].subarray(at, at + blockSize));
  }
  return { left: channels[0], right: channels[1], latency: chainLatency(effects, RATE) };
}
/** Peak level of the last part, once the effect has settled. */
const settled = (data: Float32Array) => Math.max(...data.subarray(data.length * 0.75).map(Math.abs));
const db = (ratio: number) => 20 * Math.log10(ratio);
/** How much louder a tone comes out, in decibels. */
const response = (type: string, params: Params, hz: number) => db(settled(run(type, params, sine(hz, 0.1)).left) / 0.1);

let seed = 1;
const random = () => ((seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647) * 2 - 1;

describe('every effect', () => {
  it.each(EFFECTS.map((effect) => effect.type))('%s stays stable, and block size makes no difference', (type) => {
    const extremes = (pick: 'min' | 'max') => Object.fromEntries((EFFECTS.find((e) => e.type === type)?.params ?? []).map((p) => [p.key, p[pick]]));
    seed = 5;
    const noise = Float32Array.from({ length: RATE }, () => random() * 0.8);
    const sound: Sound = (t) => noise[Math.round(t * RATE)] ?? 0;
    for (const params of [{}, extremes('min'), extremes('max')]) {
      const small = run(type, params, sound, sine(440));
      const large = run(type, params, sound, sine(440), 1, 4096);
      expect(small.left.every(Number.isFinite)).toBe(true);
      expect(settled(small.left)).toBeLessThan(5000);
      expect(small.left).toEqual(large.left);
      expect(small.right).toEqual(large.right);
    }
  });
});

describe('tone', () => {
  it('high-pass and low-pass remove one side of the spectrum', () => {
    expect(response('high-pass', { frequency: 1000 }, 250)).toBeCloseTo(-48, -1);
    expect(response('high-pass', { frequency: 1000 }, 5000)).toBeCloseTo(0, 0);
    expect(response('high-pass', { frequency: 1000 }, 1000)).toBeCloseTo(-3, 0);
    expect(response('low-pass', { frequency: 1000 }, 4000)).toBeLessThan(-45);
    expect(response('low-pass', { frequency: 1000 }, 200)).toBeCloseTo(0, 0);
  });
  it('equalizers change their own band and leave the rest', () => {
    expect(response('graphic-eq', { b1000: 9 }, 1000)).toBeCloseTo(9, 0);
    expect(response('graphic-eq', { b1000: 9 }, 60)).toBeCloseTo(0, 0);
    expect(response('graphic-eq', {}, 1000)).toBeCloseTo(0, 3);
    expect(response('parametric-eq', { lowGain: 6 }, 40)).toBeCloseTo(6, 0);
    expect(response('parametric-eq', { highGain: -12 }, 16_000)).toBeCloseTo(-12, 0);
    expect(response('parametric-eq', { bGain: 10, bFrequency: 2000, bQ: 4 }, 2000)).toBeCloseTo(10, 0);
  });
});

describe('level', () => {
  it('amplifies', () => expect(response('amplify', { gain: 6 }, 440)).toBeCloseTo(6, 1));
  it('compresses what is above the threshold by the ratio', () => {
    // -6 dB in, 24 dB over the threshold of -30, at 4:1 leaves 6 dB over.
    const out = settled(run('compressor', { threshold: -30, ratio: 4, attack: 1, release: 1000 }, sine(440, 0.5)).left);
    expect(db(out)).toBeGreaterThan(-25);
    expect(db(out)).toBeLessThan(-22);
    expect(response('compressor', { threshold: -10, ratio: 4 }, 440)).toBeCloseTo(0, 1);
  });
  it('never exceeds the ceiling of the limiter, even on sudden peaks', () => {
    seed = 3;
    const spiky: Sound = (t) => (random() > 0.99 ? 3 : 0.3) * Math.sin(2 * Math.PI * 700 * t);
    const { left } = run('limiter', { gain: 6, ceiling: -3 }, spiky);
    const peak = Math.max(...left.map(Math.abs));
    expect(db(peak)).toBeLessThanOrEqual(-3 + 1e-3);
    expect(db(peak)).toBeGreaterThan(-3.5);
  });
  it('the limiter only delays sound that is quiet enough', () => {
    const { left, latency } = run('limiter', {}, sine(440, 0.3));
    expect(latency).toBe(240);
    for (let i = latency; i < 2000; i++) expect(left[i]).toBeCloseTo(sine(440, 0.3)((i - latency) / RATE), 5);
  });
  it('gates pauses but not speech', () => {
    expect(db(settled(run('gate', { threshold: -40, reduction: 30, release: 50 }, sine(440, 0.003)).left) / 0.003)).toBeCloseTo(-30, 0);
    expect(response('gate', { threshold: -40 }, 440)).toBeCloseTo(0, 1);
  });
});

describe('space', () => {
  const click: Sound = (t) => (t === 0 ? 1 : 0);
  const at = (data: Float32Array, ms: number) => data[Math.round((ms / 1000) * RATE)] as number;
  it('repeats echoes at the right time and level', () => {
    const { left } = run('echo', { time: 200, feedback: 50, mix: 100 }, click);
    expect([0, 200, 400, 600].map((ms) => at(left, ms))).toEqual([1, 1, 0.5, 0.25]);
    expect(at(left, 100)).toBe(0);
  });
  it('bounces echoes from side to side', () => {
    const { left, right } = run('echo', { time: 100, feedback: 50, bounce: 100, mix: 100 }, click);
    expect([at(left, 100), at(right, 100)]).toEqual([1, 0]);
    expect([at(left, 200), at(right, 200)]).toEqual([0, 1]);
  });
  it('lets a room ring on, longer when it is larger', () => {
    const tail = (size: number) => run('reverb', { size, mix: 100 }, click).left.subarray(RATE / 2).reduce((sum, x) => sum + x * x, 0);
    expect(tail(20)).toBeGreaterThan(0);
    expect(tail(90)).toBeGreaterThan(tail(20) * 10);
  });
  it('widens, narrows and leaves the middle alone', () => {
    const mono = run('stereo-width', { width: 0 }, sine(440), sine(660));
    expect(mono.left).toEqual(mono.right);
    const same = run('stereo-width', { width: 200 }, sine(440));
    expect(settled(same.left)).toBeCloseTo(0.5, 2);
  });
  it.each(['chorus', 'flanger'])('%s moves', (type) => {
    const { left } = run(type, {}, sine(440));
    const levels = Array.from({ length: 10 }, (_, i) => Math.max(...left.subarray(i * 4800, (i + 1) * 4800)));
    expect(Math.max(...levels) - Math.min(...levels)).toBeGreaterThan(0.02);
  });
});

describe('noise reduction', () => {
  it('without a learned noise, only delays the sound', () => {
    const { left, latency } = run('noise-reduction', {}, sine(440));
    for (let i = latency; i < 6000; i++) expect(left[i]).toBeCloseTo(sine(440)((i - latency) / RATE), 5);
  });
  it('removes a learned noise and keeps the sound', () => {
    seed = 9;
    const noise = Float32Array.from({ length: 2 * RATE }, () => random() * 0.02);
    const hiss: Sound = (t) => noise[Math.round(t * RATE)] ?? 0;
    const profiler = new NoiseProfiler(RATE);
    profiler.add(noise.subarray(0, RATE), noise.subarray(0, RATE));
    const profile = profiler.finish() ?? '';
    const rms = (data: Float32Array) => Math.sqrt(data.subarray(RATE).reduce((sum, x) => sum + x * x, 0) / RATE);
    const quiet = run('noise-reduction', { reduction: 20, profile }, hiss, hiss, 2).left;
    expect(db(rms(quiet) / rms(noise))).toBeLessThan(-15);
    const both = run('noise-reduction', { reduction: 20, profile }, (t) => sine(440)(t) + hiss(t), undefined, 2).left;
    expect(rms(both)).toBeCloseTo(0.5 / Math.SQRT2, 1);
  });
  it('needs enough sound to learn from', () => expect(new NoiseProfiler(RATE).finish()).toBeUndefined());
});

it('lines up tracks with different delays', () => {
  const chain = new EffectChain(RATE, 100);
  const data = new Float32Array(300);
  data[0] = 1;
  chain.process(data, new Float32Array(300));
  expect(data.indexOf(1)).toBe(100);
});

describe('voice effects', () => {
  const RATE = 48_000;
  const level = (sound: Float32Array, hz: number) => {
    let [re, im] = [0, 0];
    for (let i = 12_000; i < 36_000; i++) {
      re += (sound[i] as number) * Math.cos((2 * Math.PI * hz * i) / RATE);
      im += (sound[i] as number) * Math.sin((2 * Math.PI * hz * i) / RATE);
    }
    return (2 * Math.hypot(re, im)) / 24_000;
  };
  /** A voice in the middle, a guitar on the left, keys on the right, and a bass in the middle. */
  const run = (type: string) => {
    const tone = (hz: number, i: number) => 0.2 * Math.sin((2 * Math.PI * hz * i) / RATE);
    const left = Float32Array.from({ length: RATE }, (_, i) => tone(440, i) + tone(1200, i) + tone(60, i));
    const right = Float32Array.from({ length: RATE }, (_, i) => tone(440, i) + tone(3000, i) + tone(60, i));
    const effect = findEffect(type);
    if (!effect) throw new Error(type);
    const processor = effect.create(RATE);
    processor.update(resolveParams(effect, {}), {});
    for (let at = 0; at < RATE; at += 500) processor.process(left.subarray(at, at + 500), right.subarray(at, at + 500));
    return { voice: level(left, 440), guitar: level(left, 1200), keys: level(right, 3000), bass: level(left, 60) };
  };
  it('turns the voice down and leaves the rest', () => {
    const { voice, guitar, keys, bass } = run('reduce-vocals');
    expect(voice).toBeLessThan(0.02);
    for (const other of [guitar, keys, bass]) expect(other).toBeGreaterThan(0.17);
  });
  it('keeps only the voice', () => {
    const { voice, guitar, keys, bass } = run('isolate-voice');
    expect(voice).toBeGreaterThan(0.17);
    for (const other of [guitar, keys, bass]) expect(other).toBeLessThan(0.02);
  });
});
