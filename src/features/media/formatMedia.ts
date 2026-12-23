import type { MediaItem } from '@/core/media/schema';
import { microsToSeconds, type Micros } from '@/core/time/micros';

export function formatBytes(bytes: number): string {
  if (bytes < 1000) return `${bytes} bytes`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1000;
  let unit = 0;
  while (value >= 999.5 && unit < units.length - 1) {
    value /= 1000;
    unit += 1;
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
}

export function formatDuration(duration: Micros): string {
  const total = Math.max(duration > 0 ? 1 : 0, Math.round(microsToSeconds(duration)));
  const pad = (value: number) => String(value).padStart(2, '0');
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return hours ? `${hours}:${pad(minutes)}:${pad(total % 60)}` : `${minutes}:${pad(total % 60)}`;
}

const FORMATS: Record<string, string> = {
  'audio/mpeg': 'MP3',
  'audio/wav': 'WAV',
  'audio/flac': 'FLAC',
  'audio/ogg': 'Ogg',
  'application/ogg': 'Ogg',
  'audio/aac': 'AAC',
  'audio/mp4': 'M4A',
  'audio/quicktime': 'QuickTime audio',
  'audio/webm': 'WebM audio',
  'audio/x-matroska': 'Matroska audio',
  'video/mp4': 'MP4',
  'video/quicktime': 'MOV',
  'video/webm': 'WebM',
  'video/x-matroska': 'MKV',
};

const CODECS: Record<string, string> = {
  avc: 'H.264',
  hevc: 'H.265 (HEVC)',
  vp8: 'VP8',
  vp9: 'VP9',
  av1: 'AV1',
  aac: 'AAC',
  mp3: 'MP3',
  opus: 'Opus',
  vorbis: 'Vorbis',
  flac: 'FLAC',
};
const codecName = (codec: string | null) => codec && (CODECS[codec] ?? codec);

export const formatName = ({ mimeType }: Pick<MediaItem, 'mimeType'>): string =>
  FORMATS[mimeType] ?? (mimeType.split('/')[1] ?? mimeType).toUpperCase();

export function describeMedia(item: MediaItem): string {
  const detail = item.duration !== null ? formatDuration(item.duration) : `${item.width} × ${item.height}`;
  return `${formatName(item)}, ${detail}, ${formatBytes(item.sizeBytes)}`;
}

/** Label and value pairs for the details view. Only what is known is listed. */
export function mediaFacts(item: MediaItem): [string, string][] {
  const channels = item.channels === 1 ? 'mono' : item.channels === 2 ? 'stereo' : `${item.channels} channels`;
  const facts: [string, string | null][] = [
    ['Format', formatName(item)],
    ['File size', formatBytes(item.sizeBytes)],
    ['Length', item.duration === null ? null : formatDuration(item.duration)],
    ['Dimensions', item.width && item.height ? `${item.width} × ${item.height}` : null],
    ['Frame rate', item.frameRate ? `${Number(item.frameRate.toFixed(2))} fps` : null],
    ['Video codec', codecName(item.videoCodec)],
    ['Audio', item.sampleRate ? `${item.sampleRate / 1000} kHz, ${channels}` : null],
    ['Audio codec', codecName(item.audioCodec)],
  ];
  return facts.filter((fact): fact is [string, string] => fact[1] !== null);
}
