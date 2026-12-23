import { EditError } from '../project/EditError';

/** A color table: for steps of red, green and blue, which color to show instead. Red changes fastest. */
export interface CubeTable {
  title: string | undefined;
  size: number;
  /** Three bytes for each entry. */
  colors: Uint8Array<ArrayBuffer>;
}

/** Larger tables are made smaller. The difference cannot be seen, and projects stay small. */
const MAX_SIZE = 33;
export const MAX_CUBE_BYTES = 20_000_000;

/** Reads a .cube file, the usual format for color looks (LUTs). */
export function parseCube(text: string): CubeTable {
  let size = 0;
  let title: string | undefined;
  let low = [0, 0, 0];
  let high = [1, 1, 1];
  const values: number[] = [];
  for (const line of text.split(/\r?\n/)) {
    const words = line.trim().split(/\s+/);
    const [first = ''] = words;
    if (first === '' || first.startsWith('#')) continue;
    if (/^[-+.\d]/.test(first)) {
      const color = words.map(Number);
      if (color.length !== 3 || !color.every(Number.isFinite)) throw new EditError('This .cube file has a line that can’t be read.');
      values.push(...color);
    } else if (first === 'LUT_3D_SIZE') size = Number(words[1]);
    else if (first === 'LUT_1D_SIZE') throw new EditError('This is a one-dimensional LUT. Only three-dimensional ones can be used.');
    else if (first === 'DOMAIN_MIN') low = words.slice(1, 4).map(Number);
    else if (first === 'DOMAIN_MAX') high = words.slice(1, 4).map(Number);
    else if (first === 'TITLE') title = /"(.*)"/.exec(line)?.[1]?.trim().slice(0, 80) || undefined;
  }
  if (!Number.isInteger(size) || size < 2 || size > 129) throw new EditError('This file is not a color look in the .cube format.');
  if (values.length !== size ** 3 * 3) throw new EditError('This .cube file is not complete.');
  if (low.some((value) => value !== 0) || high.some((value) => value !== 1)) throw new EditError('This .cube file is made for a different range of colors and can’t be used.');
  const target = Math.min(size, MAX_SIZE);
  const colors = new Uint8Array(target ** 3 * 3);
  const sample = (r: number, g: number, b: number, channel: number) => values[((b * size + g) * size + r) * 3 + channel] as number;
  const place = (index: number) => {
    const exact = (index * (size - 1)) / (target - 1);
    const base = Math.min(size - 2, Math.floor(exact));
    return [base, exact - base] as const;
  };
  let at = 0;
  for (let b = 0; b < target; b++) {
    for (let g = 0; g < target; g++) {
      for (let r = 0; r < target; r++) {
        const [[r0, fr], [g0, fg], [b0, fb]] = [place(r), place(g), place(b)];
        for (let channel = 0; channel < 3; channel++) {
          let sum = 0;
          for (const [db, wb] of [[0, 1 - fb], [1, fb]] as const) {
            for (const [dg, wg] of [[0, 1 - fg], [1, fg]] as const) {
              for (const [dr, wr] of [[0, 1 - fr], [1, fr]] as const) if (wb * wg * wr > 0) sum += wb * wg * wr * sample(r0 + dr, g0 + dg, b0 + db, channel);
            }
          }
          colors[at++] = Math.round(Math.max(0, Math.min(1, sum)) * 255);
        }
      }
    }
  }
  return { title, size: target, colors };
}

export const toBase64 = (bytes: Uint8Array): string => {
  let text = '';
  for (let index = 0; index < bytes.length; index += 8192) text += String.fromCharCode(...bytes.subarray(index, index + 8192));
  return btoa(text);
};
export const fromBase64 = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));
