import { expect, it } from 'vitest';
import { micros } from '@/core/time/micros';
import { sampleItem } from '@/test/mediaSamples';
import { describeMedia, formatBytes, formatDuration } from './formatMedia';

it.each([
  [900, '900 bytes'],
  [1500, '1.5 KB'],
  [999_999, '1.0 MB'],
  [44_000_000, '44 MB'],
  [3_200_000_000, '3.2 GB'],
])('formats %d bytes as %s', (bytes, expected) => expect(formatBytes(bytes)).toBe(expected));

it.each([
  [0, '0:00'],
  [200_000, '0:01'],
  [65_000_000, '1:05'],
  [3_725_000_000, '1:02:05'],
])('formats %d microseconds as %s', (time, expected) => expect(formatDuration(micros(time))).toBe(expected));

it('describes a file', () => expect(describeMedia(sampleItem('a'))).toBe('MP3, 0:02, 7 bytes'));
