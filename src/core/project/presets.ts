import type { FrameRate } from '../time/micros';
import type { ProjectSettings } from './schema';

export interface CanvasPreset {
  id: string;
  label: string;
  ratio: string;
  use: string;
  width: number;
  height: number;
}

export const DEFAULT_CANVAS: CanvasPreset = {
  id: 'landscape',
  label: 'Landscape',
  ratio: '16:9',
  use: 'YouTube, presentations',
  width: 1920,
  height: 1080,
};

export const CANVAS_PRESETS: readonly CanvasPreset[] = [
  DEFAULT_CANVAS,
  { id: 'vertical', label: 'Vertical', ratio: '9:16', use: 'Shorts, Reels, TikTok', width: 1080, height: 1920 },
  { id: 'square', label: 'Square', ratio: '1:1', use: 'Feeds, album covers', width: 1080, height: 1080 },
  { id: 'portrait', label: 'Portrait', ratio: '4:5', use: 'Instagram feed', width: 1080, height: 1350 },
  { id: 'landscape-4k', label: 'Landscape 4K', ratio: '16:9', use: 'High-resolution video', width: 3840, height: 2160 },
];

export const FRAME_RATES: readonly (FrameRate & { label: string })[] = [
  { num: 24000, den: 1001, label: '23.976 fps' },
  { num: 24, den: 1, label: '24 fps' },
  { num: 25, den: 1, label: '25 fps' },
  { num: 30000, den: 1001, label: '29.97 fps' },
  { num: 30, den: 1, label: '30 fps' },
  { num: 50, den: 1, label: '50 fps' },
  { num: 60, den: 1, label: '60 fps' },
];

export const SAMPLE_RATES: readonly { value: number; label: string }[] = [
  { value: 44_100, label: '44.1 kHz' },
  { value: 48_000, label: '48 kHz' },
  { value: 96_000, label: '96 kHz' },
];

export const presetForCanvas = ({ width, height }: ProjectSettings['canvas']): CanvasPreset | undefined =>
  CANVAS_PRESETS.find((preset) => preset.width === width && preset.height === height);

export const frameRateLabel = ({ num, den }: FrameRate): string =>
  FRAME_RATES.find((rate) => rate.num === num && rate.den === den)?.label ?? `${(num / den).toFixed(3)} fps`;

export const defaultSettings = (canvas: Pick<CanvasPreset, 'width' | 'height'> = DEFAULT_CANVAS): ProjectSettings => ({
  canvas: { width: canvas.width, height: canvas.height },
  frameRate: { num: 30, den: 1 },
  sampleRate: 48_000,
});
