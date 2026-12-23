/** Second-order filters after Robert Bristow-Johnson's Audio EQ Cookbook. */
export type FilterKind = 'lowpass' | 'highpass' | 'peak' | 'lowshelf' | 'highshelf';

export type Coefficients = readonly [b0: number, b1: number, b2: number, a1: number, a2: number];

export function design(kind: FilterKind, sampleRate: number, frequency: number, q: number, gainDb = 0): Coefficients {
  const w = (2 * Math.PI * Math.min(frequency, sampleRate * 0.49)) / sampleRate;
  const [cos, alpha, a] = [Math.cos(w), Math.sin(w) / (2 * q), 10 ** (gainDb / 40)];
  const norm = (b0: number, b1: number, b2: number, a0: number, a1: number, a2: number): Coefficients => [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
  if (kind === 'lowpass') return norm((1 - cos) / 2, 1 - cos, (1 - cos) / 2, 1 + alpha, -2 * cos, 1 - alpha);
  if (kind === 'highpass') return norm((1 + cos) / 2, -(1 + cos), (1 + cos) / 2, 1 + alpha, -2 * cos, 1 - alpha);
  if (kind === 'peak') return norm(1 + alpha * a, -2 * cos, 1 - alpha * a, 1 + alpha / a, -2 * cos, 1 - alpha / a);
  const s = 2 * Math.sqrt(a) * alpha;
  const sign = kind === 'lowshelf' ? 1 : -1;
  return norm(
    a * (a + 1 - sign * (a - 1) * cos + s),
    sign * 2 * a * (a - 1 - sign * (a + 1) * cos),
    a * (a + 1 - sign * (a - 1) * cos - s),
    a + 1 + sign * (a - 1) * cos + s,
    sign * -2 * (a - 1 + sign * (a + 1) * cos),
    a + 1 + sign * (a - 1) * cos - s,
  );
}

export class Biquad {
  private c: Coefficients = [1, 0, 0, 0, 0];
  private readonly state = [new Float64Array(2), new Float64Array(2)] as const;

  set(coefficients: Coefficients): void {
    this.c = coefficients;
  }

  process(data: Float32Array, channel: 0 | 1): void {
    const [b0, b1, b2, a1, a2] = this.c;
    if (b0 === 1 && b1 === a1 && b2 === a2) return;
    const state = this.state[channel];
    let z1 = state[0] as number;
    let z2 = state[1] as number;
    for (let i = 0; i < data.length; i++) {
      const x = data[i] as number;
      const y = b0 * x + z1;
      z1 = b1 * x - a1 * y + z2;
      z2 = b2 * x - a2 * y;
      data[i] = y;
    }
    // Numbers too small to hear make some processors very slow.
    state[0] = Math.abs(z1) < 1e-20 ? 0 : z1;
    state[1] = Math.abs(z2) < 1e-20 ? 0 : z2;
  }
}
