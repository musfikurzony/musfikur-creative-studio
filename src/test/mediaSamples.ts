import type { MediaItem } from '@/core/media/schema';
import { micros } from '@/core/time/micros';

export const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
export const mp3Bytes = new Uint8Array([0xff, 0xfb, 0x90, 0x00, 9, 9, 9]);

export function sampleItem(id: string, overrides: Partial<MediaItem> = {}): MediaItem {
  return {
    version: 1,
    id,
    kind: 'audio',
    name: `${id}.mp3`,
    mimeType: 'audio/mpeg',
    sizeBytes: mp3Bytes.length,
    duration: micros(2_000_000),
    width: null,
    height: null,
    frameRate: null,
    videoCodec: null,
    audioCodec: 'mp3',
    sampleRate: 44_100,
    channels: 2,
    decodable: true,
    fingerprint: `print-${id}`,
    importedAt: 1,
    ...overrides,
  };
}
