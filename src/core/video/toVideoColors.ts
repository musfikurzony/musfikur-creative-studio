/** What the bytes mean: the usual colors for video, which every player and TV expects. */
export const VIDEO_COLORS = { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false } as const;

// The factors of BT.709 for the range from 16 to 235, times 65536.
const [YR, YG, YB] = [11_966, 40_254, 4064];
const [UR, UG, UB] = [-6596, -22_189, 28_785];
const [VR, VG, VB] = [28_785, -26_145, -2640];
const HALF = 32_768;

/**
 * Turns pixels into the form that video files hold (I420): the brightness of all pixels, then two color differences at
 * half size. Browsers can do this by themselves, but then use the full range of numbers from 0 to 255. Players that do
 * not expect that show black and white wrongly.
 *
 * Both sides must be even. `target` needs one and a half bytes for each pixel.
 */
export function toVideoColors(rgba: Uint8ClampedArray, width: number, height: number, target: Uint8Array): void {
  const pixels = width * height;
  let chroma = pixels;
  const quarter = pixels / 4;
  const line = width * 4;
  for (let y = 0; y < height; y += 2) {
    let above = y * line;
    let below = above + line;
    let out = y * width;
    for (let x = 0; x < width; x += 2) {
      const r1 = rgba[above] as number, g1 = rgba[above + 1] as number, b1 = rgba[above + 2] as number;
      const r2 = rgba[above + 4] as number, g2 = rgba[above + 5] as number, b2 = rgba[above + 6] as number;
      const r3 = rgba[below] as number, g3 = rgba[below + 1] as number, b3 = rgba[below + 2] as number;
      const r4 = rgba[below + 4] as number, g4 = rgba[below + 5] as number, b4 = rgba[below + 6] as number;
      target[out] = ((YR * r1 + YG * g1 + YB * b1 + HALF) >> 16) + 16;
      target[out + 1] = ((YR * r2 + YG * g2 + YB * b2 + HALF) >> 16) + 16;
      target[out + width] = ((YR * r3 + YG * g3 + YB * b3 + HALF) >> 16) + 16;
      target[out + width + 1] = ((YR * r4 + YG * g4 + YB * b4 + HALF) >> 16) + 16;
      const r = r1 + r2 + r3 + r4, g = g1 + g2 + g3 + g4, b = b1 + b2 + b3 + b4;
      target[chroma] = ((UR * r + UG * g + UB * b + 4 * HALF) >> 18) + 128;
      target[chroma + quarter] = ((VR * r + VG * g + VB * b + 4 * HALF) >> 18) + 128;
      chroma += 1;
      above += 8;
      below += 8;
      out += 2;
    }
  }
}
