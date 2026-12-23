import { BufferTarget, Output, VideoSample, VideoSampleSource, WebMOutputFormat } from 'mediabunny';
import type { Sighting } from '@/core/ai/follow';
import { difference } from '@/core/ai/scenes';
import type { Report } from '../audio/workerJob';
import { copyOf, openPicture, type PictureFrame } from '../video/openPicture';
import { openPersonFinder, type Matte } from './findPerson';

export interface PeopleJob {
  file: Blob;
  /** The part of the file that is used, in seconds. */
  from: number;
  to: number;
  task: { kind: 'cutout'; still: boolean; framesPerSecond: number; fine: boolean } | { kind: 'follow' };
}

export interface PeopleResult {
  /** A picture or a video with a see-through background. */
  file?: Blob;
  sightings: Sighting[];
  /** Whether it was a person that was followed, or movement. */
  person: boolean;
  size: { width: number; height: number };
}

const LOADING = 'Getting the picture model';
const FOLLOWED_PER_SECOND = 3;
/** Larger video would take very long, and phones could not play it. */
const MAX_VIDEO_SIDE = 1920;
/** Less than this part of the picture is no person, only a mistake. */
const SMALLEST = 0.01;

async function* each(times: readonly number[]) {
  yield* times;
}

const areaOf = ({ values }: Matte) => values.reduce((sum, value) => sum + value, 0) / values.length;

/** Cuts people out with a canvas for each job, so that nothing is made anew for each frame. */
function cutter(width: number, height: number) {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const mask = new OffscreenCanvas(1, 1);
  const maskContext = mask.getContext('2d');
  if (!context || !maskContext) throw new Error('This picture is too large for this browser.');
  return {
    canvas,
    context,
    cut(picture: PictureFrame, matte: Matte) {
      if (mask.width !== matte.width || mask.height !== matte.height) Object.assign(mask, { width: matte.width, height: matte.height });
      const image = maskContext.createImageData(matte.width, matte.height);
      for (let i = 0; i < matte.values.length; i++) image.data[i * 4 + 3] = (matte.values[i] as number) * 255;
      maskContext.putImageData(image, 0, 0);
      context.globalCompositeOperation = 'copy';
      picture.draw(context, 0, 0, picture.width, picture.height, 0, 0, width, height);
      context.globalCompositeOperation = 'destination-in';
      context.imageSmoothingQuality = 'high';
      context.drawImage(mask, 0, 0, width, height);
    },
  };
}

/** Edges that only shake a little are kept calm, while real movement is followed at once. */
function calm(before: Matte | undefined, now: Matte): Matte {
  if (!before || before.values.length !== now.values.length) return now;
  const values = now.values.map((value, i) => {
    const last = before.values[i] as number;
    return Math.abs(value - last) < 0.25 ? (value + last) / 2 : value;
  });
  return { ...now, values };
}

/** Finds people in a clip, to cut them out or to follow them. */
export async function findPeople({ file, from, to, task }: PeopleJob, report: Report): Promise<PeopleResult> {
  report(0, LOADING);
  const finder = await openPersonFinder(task.kind === 'follow' ? 384 : task.still ? 1024 : task.fine ? 640 : 448, (fraction) => report(fraction, LOADING));
  const source = await openPicture(file);
  try {
    if (task.kind === 'follow') return await follow();
    return task.still ? await cutPicture() : await cutVideo(task.framesPerSecond);
  } finally {
    source.close();
    await finder.close();
  }

  async function cutPicture(): Promise<PeopleResult> {
    const stage = 'Cutting out';
    report(0, stage);
    const picture = await source.frameAt(from);
    if (!picture) throw new Error('This picture can’t be read.');
    try {
      const matte = await finder.find(picture);
      if (areaOf(matte) < SMALLEST) throw new Error('No person was found in this picture.');
      const scale = Math.min(1, 4096 / Math.max(picture.width, picture.height));
      const { canvas, cut } = cutter(Math.round(picture.width * scale), Math.round(picture.height * scale));
      cut(picture, matte);
      return { file: await canvas.convertToBlob({ type: 'image/png' }), sightings: [], person: true, size: { width: picture.width, height: picture.height } };
    } finally {
      picture.close();
    }
  }

  async function cutVideo(framesPerSecond: number): Promise<PeopleResult> {
    const stage = 'Cutting out';
    report(0, stage);
    const count = Math.max(1, Math.ceil((to - from) * framesPerSecond - 0.01));
    const times = Array.from({ length: count }, (_, i) => from + (i + 0.5) / framesPerSecond);
    const target = new BufferTarget();
    const output = new Output({ format: new WebMOutputFormat(), target });
    let video: { cutter: ReturnType<typeof cutter>; samples: VideoSampleSource } | undefined;
    let [index, area] = [0, 0];
    let [last, size] = [undefined as Matte | undefined, { width: 0, height: 0 }];
    try {
      for await (const decoded of source.frames(each(times))) {
        if (!decoded) throw new Error('A part of this video can’t be read.');
        // Decoders have few frames to give away, and finding a person takes a while.
        const picture = await copyOf(decoded, MAX_VIDEO_SIDE);
        decoded.close();
        if (!video) {
          size = { width: picture.width, height: picture.height };
          const scale = Math.min(1, MAX_VIDEO_SIDE / Math.max(size.width, size.height));
          const [width, height] = [size.width, size.height].map((side) => Math.max(2, Math.round((side * scale) / 2) * 2)) as [number, number];
          const share = Math.sqrt((width * height) / (1920 * 1080));
          const samples = new VideoSampleSource({ codec: 'vp9', bitrate: Math.round(10e6 * share), alpha: 'keep', keyFrameInterval: 1 });
          output.addVideoTrack(samples, { frameRate: framesPerSecond });
          await output.start();
          video = { cutter: cutter(width, height), samples };
        }
        const matte = calm(last, await finder.find(picture));
        last = matte;
        area = Math.max(area, areaOf(matte));
        video.cutter.cut(picture, matte);
        picture.close();
        const sample = new VideoSample(video.cutter.canvas, { timestamp: index / framesPerSecond, duration: 1 / framesPerSecond });
        try {
          await video.samples.add(sample);
        } finally {
          sample.close();
        }
        index += 1;
        // Better to say so now than after minutes of work.
        if (index === Math.min(count, Math.round(framesPerSecond * 5)) && area < SMALLEST) throw new Error('No person was found in this clip.');
        report(index / count, stage);
      }
      video?.samples.close();
      await output.finalize();
    } catch (error) {
      await output.cancel().catch(() => undefined);
      throw error;
    }
    return { file: new Blob([target.buffer as ArrayBuffer], { type: 'video/webm' }), sightings: [], person: true, size };
  }

  async function follow(): Promise<PeopleResult> {
    const stage = 'Looking for what matters';
    report(0, stage);
    const count = Math.max(1, Math.floor((to - from) * FOLLOWED_PER_SECOND));
    const times = Array.from({ length: count }, (_, i) => from + (i + 0.5) / FOLLOWED_PER_SECOND);
    const people: Sighting[] = [];
    const movements: Sighting[] = [];
    let size = { width: 1, height: 1 };
    const [width, height] = [32, 18];
    const small = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
    let before: Uint8ClampedArray | undefined;
    let index = 0;
    for await (const picture of source.frames(each(times))) {
      const seconds = times[index++] as number;
      if (!picture || !small) continue;
      size = { width: picture.width, height: picture.height };
      const matte = await finder.find(picture);
      picture.draw(small, 0, 0, picture.width, picture.height, 0, 0, width, height);
      picture.close();
      const seen = middleOf(matte.width, matte.height, (i) => (matte.values[i] as number) ** 2);
      if (seen && seen.weight > SMALLEST) people.push({ time: seconds * 1e6, x: seen.x, y: seen.y });
      const { data } = small.getImageData(0, 0, width, height);
      if (before && difference(before, data) < 0.3) {
        const last = before;
        const moved = middleOf(width, height, (i) => {
          const change = Math.abs((data[i * 4] as number) - (last[i * 4] as number)) + Math.abs((data[i * 4 + 1] as number) - (last[i * 4 + 1] as number)) + Math.abs((data[i * 4 + 2] as number) - (last[i * 4 + 2] as number));
          return change > 40 ? change / 765 : 0;
        });
        if (moved && moved.weight > 0.001) movements.push({ time: seconds * 1e6, x: moved.x, y: moved.y });
      }
      before = data;
      report(index / count, stage);
    }
    const person = people.length >= Math.max(1, count * 0.2);
    return { sightings: person ? people : movements, person, size };
  }
}

function middleOf(width: number, height: number, weightAt: (index: number) => number) {
  let [sum, x, y] = [0, 0, 0];
  for (let i = 0; i < width * height; i++) {
    const weight = weightAt(i);
    sum += weight;
    x += weight * ((i % width) + 0.5);
    y += weight * (Math.floor(i / width) + 0.5);
  }
  return sum > 0 ? { x: x / sum / width, y: y / sum / height, weight: sum / (width * height) } : undefined;
}
