import * as z from 'zod';
import { colorSchema } from '../color/look';
import { FONT_IDS } from '../text/text';

export const FFT_SIZES = [1024, 2048, 4096, 8192, 16384] as const;
export const MAX_LINES = 1000;
export const MAX_LINE = 300;

const sensitivity = z.number().min(0).max(3);
const part = z.number().min(0).max(1);

/** A line of lyrics. Its time counts from the start of the clip, and is negative when the clip begins later. */
const lineSchema = z.object({ time: z.int(), text: z.string().max(MAX_LINE) });
export type LyricLine = z.infer<typeof lineSchema>;

/** Everything a visualizer clip needs to be drawn, apart from the sound itself. */
export const visualSchema = z.object({
  /** One of the modules in templates/. A plain string, so that new ones do not change the project format. */
  template: z.string().min(1),
  /** The track it listens to. Null is the whole mix. */
  source: z.string().min(1).nullable(),
  /** Samples looked at for each frame. More separates low notes better, fewer react faster. */
  fftSize: z.literal(FFT_SIZES),
  /** The frequencies that are shown, in Hz. */
  low: z.number().min(20).max(2000),
  high: z.number().min(2500).max(20_000),
  bass: sensitivity,
  mid: sensitivity,
  treble: sensitivity,
  /** How slowly it falls back when the sound gets quieter. */
  smoothing: part,
  /** For movement that does not come from the sound. */
  speed: z.number().min(0).max(4),
  colors: z.tuple([colorSchema, colorSchema, colorSchema]),
  colorBy: z.enum(['position', 'level']),
  glow: part,
  /** An image of the project, for templates that show one. */
  imageId: z.string().min(1).nullable(),
  words: z.object({ content: z.string().max(500), font: z.enum(FONT_IDS) }),
  lines: z.array(lineSchema).max(MAX_LINES),
  /** The template's own settings. What is missing has its usual value. */
  params: z.record(z.string(), z.number()),
});

export type VisualSettings = z.infer<typeof visualSchema>;

export const PLAIN_VISUAL: VisualSettings = {
  template: 'bars',
  source: null,
  fftSize: 4096,
  low: 40,
  high: 14_000,
  bass: 1,
  mid: 1,
  treble: 1,
  smoothing: 0.5,
  speed: 1,
  colors: ['#4f8cff', '#8b5cf6', '#ec4899'],
  colorBy: 'position',
  glow: 0.3,
  imageId: null,
  words: { content: 'Song title', font: 'montserrat' },
  lines: [],
  params: {},
};

/** Keeps lyrics where they are in the song when a clip starts at another moment. */
export const moveLines = <T extends VisualSettings | null>(visual: T, by: number): T =>
  visual && visual.lines.length > 0 && by !== 0 ? { ...visual, lines: visual.lines.map((line) => ({ ...line, time: Math.round(line.time + by) })) } : visual;
