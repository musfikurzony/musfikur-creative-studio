import type { FontId } from '@/core/text/text';
import archivo from '@fontsource-variable/archivo/files/archivo-latin-wght-normal.woff2?url';
import archivoExt from '@fontsource-variable/archivo/files/archivo-latin-ext-wght-normal.woff2?url';
import bebas from '@fontsource/bebas-neue/files/bebas-neue-latin-400-normal.woff2?url';
import bebasExt from '@fontsource/bebas-neue/files/bebas-neue-latin-ext-400-normal.woff2?url';
import caveat from '@fontsource/caveat/files/caveat-latin-400-normal.woff2?url';
import caveatExt from '@fontsource/caveat/files/caveat-latin-ext-400-normal.woff2?url';
import caveatBold from '@fontsource/caveat/files/caveat-latin-700-normal.woff2?url';
import caveatBoldExt from '@fontsource/caveat/files/caveat-latin-ext-700-normal.woff2?url';
import mono from '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2?url';
import monoExt from '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-ext-400-normal.woff2?url';
import monoBold from '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2?url';
import monoBoldExt from '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-ext-700-normal.woff2?url';
import montserrat from '@fontsource/montserrat/files/montserrat-latin-400-normal.woff2?url';
import montserratExt from '@fontsource/montserrat/files/montserrat-latin-ext-400-normal.woff2?url';
import montserratBold from '@fontsource/montserrat/files/montserrat-latin-700-normal.woff2?url';
import montserratBoldExt from '@fontsource/montserrat/files/montserrat-latin-ext-700-normal.woff2?url';
import playfair from '@fontsource/playfair-display/files/playfair-display-latin-400-normal.woff2?url';
import playfairExt from '@fontsource/playfair-display/files/playfair-display-latin-ext-400-normal.woff2?url';
import playfairBold from '@fontsource/playfair-display/files/playfair-display-latin-700-normal.woff2?url';
import playfairBoldExt from '@fontsource/playfair-display/files/playfair-display-latin-ext-700-normal.woff2?url';

/** [regular, regular for accented letters, bold, bold for accented letters]. Loaded when a text first uses them. */
const FILES: Record<FontId, [string, string, string?, string?]> = {
  archivo: [archivo, archivoExt],
  bebas: [bebas, bebasExt],
  caveat: [caveat, caveatExt, caveatBold, caveatBoldExt],
  mono: [mono, monoExt, monoBold, monoBoldExt],
  montserrat: [montserrat, montserratExt, montserratBold, montserratBoldExt],
  playfair: [playfair, playfairExt, playfairBold, playfairBoldExt],
};
/** Thickness that one file covers. Files not listed hold a single one. */
const WEIGHTS: Partial<Record<FontId, string>> = { archivo: '100 900', bebas: '400 700' };

const BASIC = 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD';
const ACCENTED = 'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF';

/** Letters that a typeface lacks come from the computer's own fonts. */
export const fontFamily = (id: FontId): string => `"mcs-${id}", system-ui, sans-serif`;

const ready = new Set<string>();
const loading = new Map<string, Promise<void>>();

export const isFontReady = (id: FontId, bold: boolean): boolean => ready.has(`${id} ${bold}`);

export function loadFont(id: FontId, bold: boolean): Promise<void> {
  const key = `${id} ${bold}`;
  let task = loading.get(key);
  if (!task) {
    const [regular, regularExt, heavy = regular, heavyExt = regularExt] = FILES[id];
    const weight = WEIGHTS[id] ?? (bold ? '700' : '400');
    const faces = [
      new FontFace(`mcs-${id}`, `url(${bold ? heavyExt : regularExt})`, { weight, unicodeRange: ACCENTED }),
      new FontFace(`mcs-${id}`, `url(${bold ? heavy : regular})`, { weight, unicodeRange: BASIC }),
    ];
    const fonts = typeof document === 'undefined' ? (self as unknown as { fonts: FontFaceSet }).fonts : document.fonts;
    task = Promise.all(faces.map(async (face) => fonts.add(await face.load()))).then(
      () => void ready.add(key),
      (error: unknown) => {
        // Shown in one of the computer's fonts instead, and tried again next time the page is opened.
        console.warn('Typeface not loaded', error);
        ready.add(key);
      },
    );
    loading.set(key, task);
  }
  return task;
}
