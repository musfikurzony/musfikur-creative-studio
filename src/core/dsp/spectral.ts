import { Fft, hann } from './fft';

export const SPECTRAL_SIZE = 2048;
export const SPECTRAL_HOP = SPECTRAL_SIZE / 4;

/**
 * Lets an effect change the frequencies of stereo sound. `change` gets both sides in one complex spectrum: two real
 * signals fit in one, and stay apart as its even and odd halves. The sound comes out SPECTRAL_SIZE samples late.
 */
export function spectralProcess(change: (re: Float64Array, im: Float64Array) => void): (left: Float32Array, right: Float32Array) => void {
  const SIZE = SPECTRAL_SIZE;
  const HOP = SPECTRAL_HOP;
  const fft = new Fft(SIZE);
  // Used twice, before and after, so that overlapping pieces add up to exactly the original.
  const window = hann(SIZE).map(Math.sqrt);
  const side = () => ({ input: new Float64Array(SIZE), output: new Float64Array(SIZE) });
  const [a, b] = [side(), side()];
  const re = new Float64Array(SIZE);
  const im = new Float64Array(SIZE);
  let position = 0;

  function frame() {
    for (let i = 0; i < SIZE; i++) {
      re[i] = (a.input[i] as number) * (window[i] as number);
      im[i] = (b.input[i] as number) * (window[i] as number);
    }
    fft.transform(re, im);
    change(re, im);
    fft.transform(re, im, true);
    const scale = 1 / (SIZE * 2);
    for (const [{ input, output }, data] of [[a, re], [b, im]] as const) {
      input.copyWithin(0, HOP);
      output.copyWithin(0, HOP);
      output.fill(0, SIZE - HOP);
      for (let i = 0; i < SIZE; i++) output[i] = (output[i] as number) + (data[i] as number) * (window[i] as number) * scale;
    }
  }

  return (left, right) => {
    for (let i = 0; i < left.length; i++) {
      a.input[SIZE - HOP + position] = left[i] as number;
      b.input[SIZE - HOP + position] = right[i] as number;
      left[i] = a.output[position] as number;
      right[i] = b.output[position] as number;
      if (++position === HOP) {
        position = 0;
        frame();
      }
    }
  };
}
