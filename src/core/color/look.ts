import * as z from 'zod';

const signed = z.number().min(-1).max(1);
const part = z.number().min(0).max(1);
export const colorSchema = z.string().regex(/^#[0-9a-f]{6}$/i);

/** How the colors of a picture are changed. All at 0 leaves it as it is. */
export const lookSchema = z.object({
  /** In stops: 1 is twice as much light. */
  exposure: z.number().min(-3).max(3),
  brightness: signed,
  contrast: signed,
  saturation: signed,
  /** White balance: from blue to orange, and from green to pink. */
  temperature: signed,
  tint: signed,
  shadows: signed,
  highlights: signed,
  /** Colors laid over the dark and the light parts. */
  shadowColor: colorSchema,
  highlightColor: colorSchema,
  tone: part,
  /** The color table of a .cube file in `project.luts`. */
  lut: z.object({ id: z.string().min(1), amount: part }).nullable(),
  /** As a part of the picture's height, so that it looks the same at any size. */
  blur: part,
  sharpen: part,
  /** Green screen: one color becomes transparent. */
  key: z.object({ color: colorSchema, similarity: part, softness: part, spill: part }).nullable(),
});

export type Look = z.infer<typeof lookSchema>;

export const PLAIN_LOOK: Look = {
  exposure: 0,
  brightness: 0,
  contrast: 0,
  saturation: 0,
  temperature: 0,
  tint: 0,
  shadows: 0,
  highlights: 0,
  shadowColor: '#1d3a5f',
  highlightColor: '#ffb066',
  tone: 0,
  lut: null,
  blur: 0,
  sharpen: 0,
  key: null,
};

export const PLAIN_KEY: NonNullable<Look['key']> = { color: '#00ff00', similarity: 0.35, softness: 0.15, spill: 0.5 };

export const COLOR_CONTROLS = [
  ['exposure', 'Exposure'],
  ['brightness', 'Brightness'],
  ['contrast', 'Contrast'],
  ['saturation', 'Saturation'],
  ['temperature', 'Temperature'],
  ['tint', 'Tint'],
  ['shadows', 'Shadows'],
  ['highlights', 'Highlights'],
] as const satisfies readonly (readonly [keyof Look, string])[];

/** Whether a picture can be drawn without going through the graphics card. */
export const isPlainLook = (look: Look): boolean =>
  look === PLAIN_LOOK || (COLOR_CONTROLS.every(([name]) => look[name] === 0) && !look.tone && !look.lut?.amount && !look.blur && !look.sharpen && !look.key);

/** Ready-made color settings. They only move the same sliders the user has. */
export const FILTERS: { name: string; look: Partial<Look> }[] = [
  { name: 'Black and white', look: { saturation: -1, contrast: 0.12 } },
  { name: 'Warm', look: { temperature: 0.35, saturation: 0.08 } },
  { name: 'Cool', look: { temperature: -0.35, contrast: 0.05 } },
  { name: 'Vivid', look: { saturation: 0.35, contrast: 0.15 } },
  { name: 'Faded', look: { contrast: -0.25, saturation: -0.25, shadows: 0.3 } },
  { name: 'Cinema', look: { contrast: 0.15, saturation: -0.08, shadowColor: '#0f4a5c', highlightColor: '#ffb066', tone: 0.45 } },
  { name: 'Old photo', look: { saturation: -0.85, temperature: 0.3, contrast: -0.08, shadowColor: '#4a2f16', highlightColor: '#ffe3b0', tone: 0.5 } },
];

const COLOR_KEYS = [...COLOR_CONTROLS.map(([name]) => name), 'shadowColor', 'highlightColor', 'tone'] as const;
/** Only the colors of a look, with everything a filter does not mention set back. Blur and green screen stay. */
export const filterChange = (look: Partial<Look>): Partial<Look> => ({ ...Object.fromEntries(COLOR_KEYS.map((key) => [key, PLAIN_LOOK[key]])), ...look });
