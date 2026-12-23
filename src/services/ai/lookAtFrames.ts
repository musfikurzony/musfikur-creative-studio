import { difference, findCuts, type Sensitivity } from '@/core/ai/scenes';
import type { Report } from '../audio/workerJob';
import { openPicture, type PictureSource } from '../video/openPicture';

export interface FramesJob {
  file: Blob;
  /** The part of the file to look at, in seconds. */
  from: number;
  to: number;
  task: { kind: 'scenes'; framesPerSecond: number; sensitivity: Sensitivity } | { kind: 'colors' };
}

export interface FramesResult {
  /** Where new scenes begin, in seconds of the file. */
  scenes: number[];
  /** Pixels from all over the clip, four numbers each. */
  pixels: Uint8ClampedArray;
}

const [WIDTH, HEIGHT] = [48, 27];
/** Looks this often per second first. Only where something changed does it look at every frame. */
const COARSE = 5;
const COLOR_FRAMES = 12;

async function* each(times: readonly number[]) {
  yield* times;
}

function smallPictures() {
  const canvas = new OffscreenCanvas(WIDTH, HEIGHT);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('This browser can’t look at pictures.');
  context.imageSmoothingQuality = 'high';
  return async function* (source: PictureSource, times: readonly number[]) {
    for await (const picture of source.frames(each(times))) {
      context.clearRect(0, 0, WIDTH, HEIGHT);
      picture?.draw(context, 0, 0, picture.width, picture.height, 0, 0, WIDTH, HEIGHT);
      picture?.close();
      yield context.getImageData(0, 0, WIDTH, HEIGHT).data;
    }
  };
}

/** Looks at small copies of the frames of a clip. */
export async function lookAtFrames({ file, from, to, task }: FramesJob, report: Report): Promise<FramesResult> {
  const source = await openPicture(file);
  const read = smallPictures();
  const stage = 'Looking at the picture';
  report(0, stage);
  try {
    if (task.kind === 'colors') {
      const times = Array.from({ length: to > from ? COLOR_FRAMES : 1 }, (_, i) => from + ((i + 0.5) / COLOR_FRAMES) * (to - from));
      const pixels = new Uint8ClampedArray(times.length * WIDTH * HEIGHT * 4);
      let index = 0;
      for await (const data of read(source, times)) {
        pixels.set(data, index++ * data.length);
        report(index / times.length, stage);
      }
      return { scenes: [], pixels };
    }

    const { framesPerSecond, sensitivity } = task;
    const step = Math.max(1, Math.round(framesPerSecond / COARSE)) / framesPerSecond;
    const count = Math.floor((to - from) / step);
    const times = Array.from({ length: count + 1 }, (_, i) => Math.min(to - 0.5 / framesPerSecond, from + (i + 0.5 / (step * framesPerSecond)) * step));
    const changes: number[] = [];
    let before: Uint8ClampedArray | undefined;
    let index = 0;
    for await (const data of read(source, times)) {
      if (before) changes.push(difference(before, data));
      before = data;
      if (++index % 10 === 0) report((index / times.length) * 0.9, stage);
    }
    const scenes: number[] = [];
    const cuts = findCuts(changes, sensitivity);
    for (const cut of cuts) {
      const start = times[cut] as number;
      const fine = Array.from({ length: Math.round(((times[cut + 1] as number) - start) * framesPerSecond) + 1 }, (_, i) => start + i / framesPerSecond);
      let [largest, at] = [-1, start];
      let last: Uint8ClampedArray | undefined;
      let n = 0;
      for await (const data of read(source, fine)) {
        const change = last ? difference(last, data) : 0;
        if (last && change > largest) [largest, at] = [change, fine[n] as number];
        last = data;
        n += 1;
      }
      // The middle of a frame was looked at. The scene begins at its start.
      scenes.push(at - 0.5 / framesPerSecond);
    }
    report(1, stage);
    return { scenes, pixels: new Uint8ClampedArray() };
  } finally {
    source.close();
  }
}
