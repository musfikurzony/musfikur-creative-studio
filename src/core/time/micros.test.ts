import { describe, expect, it } from 'vitest';
import { frameToMicros, micros, microsToFrame, microsToSeconds, secondsToMicros } from './micros';

describe('micros', () => {
  it('stores whole microseconds', () => {
    expect(secondsToMicros(0.1 + 0.2)).toBe(300_000);
    expect(microsToSeconds(secondsToMicros(12.345678))).toBe(12.345678);
  });

  it('rejects values that are not a time', () => {
    expect(() => micros(Number.NaN)).toThrow(RangeError);
    expect(() => micros(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });

  it.each([
    { num: 24000, den: 1001 },
    { num: 25, den: 1 },
    { num: 30000, den: 1001 },
    { num: 60, den: 1 },
  ])('round-trips every frame at $num/$den', (rate) => {
    for (let frame = 0; frame < 20_000; frame++) {
      expect(microsToFrame(frameToMicros(frame, rate), rate)).toBe(frame);
    }
    const tenHours = Math.floor((36_000 * rate.num) / rate.den);
    expect(microsToFrame(frameToMicros(tenHours, rate), rate)).toBe(tenHours);
  });

  it('does not drift at 29.97 fps', () => {
    const rate = { num: 30000, den: 1001 };
    expect(frameToMicros(30_000, rate)).toBe(1001 * 1_000_000);
  });
});
