import { describe, expect, it } from 'vitest';
import { HIGHEST_HZ, LOWEST_HZ, SoundAnalyzer, SPECTRUM_BANDS } from './analysis';

const RATE = 48_000;
function analyze(seconds: number, sound: (t: number) => number) {
  const analyzer = new SoundAnalyzer(RATE, seconds * RATE);
  for (let at = 0; at < seconds * RATE; at += 5000) {
    const block = Float32Array.from({ length: Math.min(5000, seconds * RATE - at) }, (_, i) => sound((at + i) / RATE));
    analyzer.add(block, block);
  }
  return analyzer.finish();
}
const sine = (hz: number, level: number) => (t: number) => level * Math.sin(2 * Math.PI * hz * t);

describe('SoundAnalyzer', () => {
  it('measures a tone', () => {
    // EBU Tech 3341, case 1: a stereo sine of 1 kHz at -23 dBFS measures -23 LUFS.
    const tone = analyze(20, sine(1000, 10 ** (-23 / 20)));
    expect(tone.loudness).toBeCloseTo(-23, 1);
    expect(tone.peak).toBeCloseTo(-23, 1);
    expect(tone.rms).toBeCloseTo(-26, 1);
    expect(tone.seconds).toBe(20);
    expect(tone.tempo).toBeNull();
    const loudest = tone.spectrum.indexOf(Math.max(...tone.spectrum));
    const hz = LOWEST_HZ * (HIGHEST_HZ / LOWEST_HZ) ** ((loudest + 0.5) / SPECTRUM_BANDS);
    expect(hz / 1000).toBeCloseTo(1, 1);
    // A tone between two steps of the analysis reads up to 1.4 dB low.
    expect(tone.spectrum[loudest]).toBeGreaterThan(-24.5);
    expect(tone.spectrum[loudest]).toBeLessThan(-22.9);
  });

  it('leaves quiet parts out of the loudness, after EBU Tech 3341, case 3', () => {
    const level = (t: number) => (t < 10 || t >= 70 ? -36 : -23);
    const result = analyze(80, (t) => sine(1000, 10 ** (level(t) / 20))(t));
    expect(result.loudness).toBeCloseTo(-23, 1);
  });

  it('finds pauses and clipping', () => {
    const result = analyze(6, (t) => (t > 2 && t < 3.5 ? 0 : Math.max(-1, Math.min(1, sine(200, t > 5 && t < 5.01 ? 3 : 0.5)(t)))));
    expect(result.silences).toHaveLength(1);
    expect(result.silences[0]?.start).toBeCloseTo(2, 1);
    expect(result.silences[0]?.end).toBeCloseTo(3.5, 1);
    expect(result.clipping.count).toBe(1);
    expect(result.clipping.times[0]).toBeCloseTo(5, 1);
  });

  it('copes with silence and very short sounds', () => {
    expect(analyze(1, () => 0)).toMatchObject({ loudness: null, tempo: null, silences: [{ start: 0, end: 1 }] });
    expect(analyze(0.02, sine(440, 0.5)).peak).toBeCloseTo(-6, 0);
  });

  it.each([72, 100, 128, 150])('finds a beat of %d per minute', (tempo) => {
    const beat = 60 / tempo;
    const { tempo: found } = analyze(16, (t) => {
      const [kick, hat] = [t % beat, t % (beat / 2)];
      return 0.7 * Math.sin(2 * Math.PI * 60 * kick) * Math.exp(-kick * 18) + 0.1 * Math.sin(2 * Math.PI * 7000 * hat) * Math.exp(-hat * 60);
    });
    expect(Math.abs((found ?? 0) - tempo)).toBeLessThanOrEqual(1);
  });
});
