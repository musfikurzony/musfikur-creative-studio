import type { Look } from '../color/look';

const clamp = (value: number, limit: number, low = -limit) => Math.round(Math.max(low, Math.min(limit, value)) * 100) / 100;
const linear = (value: number) => (value / 255) ** 2.2;

/**
 * Settings that give a picture normal light and neutral colors, from some of its pixels (red, green, blue, and one that
 * is not used). They only move sliders the user has, and only part of the way, so that a sunset stays a sunset.
 */
export function autoLook(pixels: Uint8ClampedArray): Partial<Look> {
  const lights: number[] = [];
  let [red, blue, neutral] = [0, 0, 0];
  for (let i = 0; i < pixels.length; i += 4) {
    const [r, g, b] = [pixels[i] as number, pixels[i + 1] as number, pixels[i + 2] as number];
    lights.push((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255);
    const most = Math.max(r, g, b);
    // Strong colors belong to things. Weak ones come from the light.
    if (most < 20 || most > 245 || most - Math.min(r, g, b) > most * 0.4) continue;
    red += linear(r);
    blue += linear(b);
    neutral += 1;
  }
  lights.sort((a, b) => a - b);
  const at = (part: number) => lights[Math.floor((lights.length - 1) * part)] ?? 0.5;
  // A single color or a black picture tells nothing about the light.
  if (at(0.98) - at(0.02) < 0.05) return {};

  const temperature = neutral > pixels.length / 4 / 20 && red + blue > 0 ? clamp(((blue - red) / (red + blue) / 0.45) * 0.6, 0.4) : 0;
  const exposure = clamp(Math.log2((0.45 / Math.max(0.05, at(0.5))) ** 2.2) * 0.5, 1.2, -0.8);
  const lit = (value: number) => Math.min(1, value * 2 ** (exposure / 2.2));
  const [dark, bright] = [lit(at(0.02)), lit(at(0.98))];
  const gain = Math.max(1, Math.min(1.5, 0.9 / (bright - dark)));
  const brightness = clamp((0.5 - (dark + bright) / 2) * gain, 0.2);
  return { exposure, temperature, contrast: clamp((gain - 1) / 2, 0.25), brightness, saturation: 0.06 };
}
