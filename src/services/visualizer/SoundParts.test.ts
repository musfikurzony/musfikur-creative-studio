import { describe, expect, it, vi } from 'vitest';
import { SoundParts } from './SoundParts';

const RATE = 100;
/** Each sample has its own place as its value. */
const load = vi.fn(async ({ start, end }: { start: number; end: number }) => Float32Array.from({ length: ((end - start) / 1e6) * RATE }, (_, i) => (start / 1e6) * RATE + i));

describe('SoundParts', () => {
  it('reads across parts, with silence before the start', async () => {
    const parts = new SoundParts(load, RATE, 20e6);
    expect(parts.has(3, 5)).toBe(false);
    await parts.whenReady(-1, 5);
    expect(parts.has(-1, 5)).toBe(true);
    const target = new Float32Array(4);
    parts.read(398, target);
    expect([...target]).toEqual([398, 399, 400, 401]);
    parts.read(-2, target);
    expect([...target]).toEqual([0, 0, 0, 1]);
  });
  it('needs nothing after the end or for an empty project', () => {
    expect(new SoundParts(load, RATE, 4e6).has(4, 90)).toBe(true);
    expect(new SoundParts(load, RATE, 0).has(-1, 90)).toBe(true);
  });
  it('keeps a bounded amount and loads one part at a time', async () => {
    load.mockClear();
    const parts = new SoundParts(load, RATE, 1000e6);
    parts.prepare(0, 40);
    parts.prepare(500, 540);
    expect(load).toHaveBeenCalledTimes(1);
    await parts.whenReady(0, 200);
    expect(parts.has(196, 200)).toBe(true);
    expect(parts.has(0, 1)).toBe(false);
  });
  it('remembers that the sound can’t be read', async () => {
    const parts = new SoundParts(() => Promise.reject(new Error('broken')), RATE, 10e6);
    await expect(parts.whenReady(0, 1)).rejects.toThrow('broken');
    expect(parts.error).toBeInstanceOf(Error);
  });
});
