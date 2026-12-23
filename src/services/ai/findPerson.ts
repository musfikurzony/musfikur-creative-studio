import { withoutScraps } from '@/core/ai/matte';
import { loadModel } from './modelFiles';
import { ort } from './runtime';
import type { PictureFrame } from '../video/openPicture';

export interface Matte {
  width: number;
  height: number;
  /** How much each pixel belongs to a person, from 0 to 1. */
  values: Float32Array;
}

export interface PersonFinder {
  find(picture: PictureFrame): Promise<Matte>;
  close(): Promise<void>;
}

/** The model works with sides that are a multiple of this. */
const GRID = 32;

/** `side` is about how long the longer side is that the model gets to see. More finds finer edges and takes longer. */
export async function openPersonFinder(side: number, onProgress: (fraction: number) => void): Promise<PersonFinder> {
  const file = (await loadModel('modnet', onProgress)).get('onnx/model.onnx') as Blob;
  const session = await ort.InferenceSession.create(new Uint8Array(await file.arrayBuffer()), { executionProviders: ['wasm'] });
  const canvas = new OffscreenCanvas(GRID, GRID);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('This browser can’t look at pictures.');

  return {
    async find(picture) {
      const scale = side / Math.max(picture.width, picture.height);
      const [width, height] = [picture.width, picture.height].map((length) => Math.max(GRID, Math.round((length * scale) / GRID) * GRID)) as [number, number];
      if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
      context.imageSmoothingQuality = 'high';
      context.fillStyle = '#7f7f7f';
      context.fillRect(0, 0, width, height);
      picture.draw(context, 0, 0, picture.width, picture.height, 0, 0, width, height);
      const { data } = context.getImageData(0, 0, width, height);
      const pixels = width * height;
      const input = new Float32Array(pixels * 3);
      for (let i = 0; i < pixels; i++) for (let channel = 0; channel < 3; channel++) input[channel * pixels + i] = (data[i * 4 + channel] as number) / 127.5 - 1;
      const { output } = await session.run({ input: new ort.Tensor('float32', input, [1, 3, height, width]) });
      if (!output) throw new Error('The AI model gave no answer.');
      return { width, height, values: withoutScraps(output.data as Float32Array, width) };
    },
    close: () => session.release(),
  };
}
