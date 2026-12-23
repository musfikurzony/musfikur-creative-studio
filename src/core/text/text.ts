import * as z from 'zod';
import { colorSchema } from '../color/look';
import type { Placement } from '../timeline/placement';
import type { EntranceId } from '../timeline/motion';

export const FONT_IDS = ['archivo', 'montserrat', 'bebas', 'playfair', 'caveat', 'mono'] as const;
export type FontId = (typeof FONT_IDS)[number];
export const FONT_NAMES: Record<FontId, string> = {
  archivo: 'Archivo',
  montserrat: 'Montserrat',
  bebas: 'Bebas Neue',
  playfair: 'Playfair Display',
  caveat: 'Caveat',
  mono: 'JetBrains Mono',
};

export const MAX_TEXT = 2000;

export const textSchema = z.object({
  content: z.string().max(MAX_TEXT),
  font: z.enum(FONT_IDS),
  /** Height of the letters as a part of the canvas height. */
  size: z.number().min(0.01).max(1),
  bold: z.boolean(),
  italic: z.boolean(),
  color: colorSchema,
  align: z.enum(['left', 'center', 'right']),
  /** Distance between lines, in letter heights. */
  lineHeight: z.number().min(0.7).max(3),
  /** Longer lines are broken. A part of the canvas width. */
  width: z.number().min(0.05).max(2),
  /** Width in letter heights. */
  outline: z.object({ color: colorSchema, width: z.number().min(0).max(0.3) }),
  shadow: z.number().min(0).max(1),
  /** A box behind the text. */
  box: z.object({ color: colorSchema, opacity: z.number().min(0).max(1) }),
});

export type TextStyle = z.infer<typeof textSchema>;

export const PLAIN_TEXT: TextStyle = {
  content: 'Your text',
  font: 'archivo',
  size: 0.08,
  bold: true,
  italic: false,
  color: '#ffffff',
  align: 'center',
  lineHeight: 1.2,
  width: 0.86,
  outline: { color: '#000000', width: 0 },
  shadow: 0.4,
  box: { color: '#000000', opacity: 0 },
};

export interface TextPreset {
  name: string;
  text: Partial<TextStyle>;
  place: Partial<Placement>;
  enter?: EntranceId;
  leave?: EntranceId;
  /** Stays for the whole project. */
  wholeProject?: boolean;
}

export const TEXT_PRESETS = {
  title: { name: 'Title', text: { content: 'Title', size: 0.16, font: 'montserrat', shadow: 0.5 }, place: {}, enter: 'dissolve', leave: 'dissolve' },
  lowerThird: {
    name: 'Lower third',
    text: { content: 'Name\nWhat they do', size: 0.055, align: 'left', width: 0.5, shadow: 0, box: { color: '#1a1b1d', opacity: 0.8 } },
    place: { x: -0.25, y: 0.32 },
    enter: 'wipe-right',
    leave: 'wipe-right',
  },
  subtitle: { name: 'Subtitle', text: { content: 'Subtitle', size: 0.055, bold: false, shadow: 0, outline: { color: '#000000', width: 0.08 } }, place: { y: 0.38 } },
  typed: { name: 'Typed text', text: { content: 'Letter by letter', font: 'mono', size: 0.07, align: 'left', bold: false }, place: {}, enter: 'typewriter', leave: 'dissolve' },
  handwritten: { name: 'Handwritten', text: { content: 'Made with love', font: 'caveat', size: 0.14 }, place: {}, enter: 'dissolve', leave: 'dissolve' },
  watermark: { name: 'Watermark', text: { content: '© Your name', size: 0.035, bold: false, shadow: 0.3 }, place: { x: 0.36, y: 0.44, opacity: 0.6 }, wholeProject: true },
} satisfies Record<string, TextPreset>;
export type TextPresetId = keyof typeof TEXT_PRESETS;

/** Breaks text into lines that fit. Words that are too long by themselves are broken too. */
export function wrapText(content: string, maxWidth: number, measure: (text: string) => number): string[] {
  return content.split('\n').flatMap((paragraph) => {
    const lines: string[] = [];
    let line = '';
    for (const piece of paragraph.split(/(?<=\s)/)) {
      if (measure((line + piece).trimEnd()) <= maxWidth) {
        line += piece;
        continue;
      }
      if (line) lines.push(line.trimEnd());
      line = '';
      for (const letter of piece) {
        if (line && measure((line + letter).trimEnd()) > maxWidth) {
          lines.push(line);
          line = '';
        }
        line += letter;
      }
    }
    return [...lines, line.trimEnd()];
  });
}
