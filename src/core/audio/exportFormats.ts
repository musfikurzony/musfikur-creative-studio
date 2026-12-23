export const EXPORT_FORMAT_IDS = ['wav', 'mp3', 'flac', 'm4a', 'ogg'] as const;
export type ExportFormatId = (typeof EXPORT_FORMAT_IDS)[number];

export interface ExportFormat {
  id: ExportFormatId;
  label: string;
  hint: string;
  extension: string;
  mimeType: string;
  /** Bits per sample when nothing is lost, otherwise kilobits per second. Best first. */
  qualities: readonly { value: number; label: string }[];
  initial: number;
  lossless: boolean;
  /** Empty when every rate works. */
  sampleRates: readonly number[];
}

const kbps = (...values: number[]) => values.map((value) => ({ value, label: `${value} kbps` }));

export const EXPORT_FORMATS: readonly ExportFormat[] = [
  {
    id: 'wav',
    label: 'WAV',
    hint: 'Perfect quality, large file. Opens in every editor',
    extension: 'wav',
    mimeType: 'audio/wav',
    qualities: [
      { value: 32, label: '32-bit float (never clips)' },
      { value: 24, label: '24-bit' },
      { value: 16, label: '16-bit (CD quality)' },
    ],
    initial: 24,
    lossless: true,
    sampleRates: [],
  },
  {
    id: 'mp3',
    label: 'MP3',
    hint: 'Small file that plays everywhere',
    extension: 'mp3',
    mimeType: 'audio/mpeg',
    qualities: kbps(320, 256, 192, 128),
    initial: 256,
    lossless: false,
    sampleRates: [48_000, 44_100, 32_000],
  },
  {
    id: 'flac',
    label: 'FLAC',
    hint: 'Perfect quality, about half the size of WAV',
    extension: 'flac',
    mimeType: 'audio/flac',
    qualities: [
      { value: 24, label: '24-bit' },
      { value: 16, label: '16-bit (CD quality)' },
    ],
    initial: 24,
    lossless: true,
    sampleRates: [],
  },
  {
    id: 'm4a',
    label: 'M4A (AAC)',
    hint: 'Small file for phones and Apple devices',
    extension: 'm4a',
    mimeType: 'audio/mp4',
    qualities: kbps(256, 192, 128),
    initial: 192,
    lossless: false,
    sampleRates: [48_000, 44_100],
  },
  {
    id: 'ogg',
    label: 'Ogg (Opus)',
    hint: 'Best sound for a very small file. Not every device plays it',
    extension: 'ogg',
    mimeType: 'audio/ogg',
    qualities: kbps(192, 128, 96),
    initial: 128,
    lossless: false,
    sampleRates: [48_000],
  },
];

export function exportFormat(id: ExportFormatId): ExportFormat {
  const format = EXPORT_FORMATS.find((f) => f.id === id);
  if (!format) throw new Error(`Unknown format: ${id}`);
  return format;
}

export interface AudioExportSettings {
  format: ExportFormatId;
  /** One of the format's qualities. */
  quality: number;
  channels: 1 | 2;
  /** Raise or lower the whole file so its peak is -1 dB. */
  normalize: boolean;
  artist: string;
}

export const DEFAULT_AUDIO_EXPORT: AudioExportSettings = { format: 'wav', quality: 24, channels: 2, normalize: false, artist: '' };

/** A quality the format really has. */
export const qualityFor = (format: ExportFormat, quality: number): number =>
  format.qualities.some(({ value }) => value === quality) ? quality : format.initial;

export const exportSampleRate = ({ sampleRates }: ExportFormat, projectRate: number): number =>
  sampleRates.length === 0 || sampleRates.includes(projectRate) ? projectRate : (sampleRates[0] ?? projectRate);

/** Bytes, for showing before the export. FLAC depends on the sound, so this is a typical value. */
export function estimateSize({ format: id, quality, channels }: AudioExportSettings, seconds: number, projectRate: number): number {
  const format = exportFormat(id);
  if (!format.lossless) return (quality * 1000 * seconds) / 8;
  return ((exportSampleRate(format, projectRate) * channels * quality) / 8) * seconds * (id === 'flac' ? 0.6 : 1);
}
