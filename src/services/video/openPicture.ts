import { BlobSource, Input, VideoSampleSink, type VideoSample } from 'mediabunny';
import { MEDIA_FORMATS } from '../media/formats';
import { NeedsPageDecoderError } from '../media/NeedsPageDecoderError';

/** A decoded picture. It may hold memory of the graphics card, so close it as soon as it is no longer shown. */
export interface PictureFrame {
  /** As displayed, after any rotation stored in the file. */
  width: number;
  height: number;
  /** Draws a part of the picture (the first four numbers) into a box. */
  draw(context: Context2D, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number): void;
  close(): void;
}

export type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface PictureSource {
  /** What is seen at a moment of the file, in seconds. */
  frameAt(seconds: number): Promise<PictureFrame | null>;
  /** One frame for each time, in the same order. Fast when times go up. */
  frames(times: AsyncIterable<number>): AsyncGenerator<PictureFrame | null, void, undefined>;
  close(): void;
  /** Moves by itself and starts over when it ends, so it counts time from the start of the clip. */
  repeats?: true;
}

/** Larger images are scaled down. No preview or video needs more, and a phone photo can fill 200 MB. */
const MAX_IMAGE_SIDE = 4096;

export async function openPicture(file: Blob): Promise<PictureSource> {
  if (file.type === 'image/gif' && 'ImageDecoder' in globalThis) {
    const source = await openAnimation(file);
    if (source) return source;
  }
  if (file.type.startsWith('image/')) return openImage(file);
  return openVideo(file);
}

async function openVideo(file: Blob): Promise<PictureSource> {
  const input = new Input({ source: new BlobSource(file), formats: MEDIA_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error('This file has no picture in it.');
    if (await track.canDecode()) {
      const sink = new VideoSampleSink(track);
      const first = await track.getFirstTimestamp();
      const inside = (seconds: number) => Math.max(first, seconds);
      return {
        async frameAt(seconds) {
          const sample = await sink.getSample(inside(seconds));
          return sample && new SampleFrame(sample);
        },
        async *frames(times) {
          async function* moments() {
            for await (const time of times) yield inside(time);
          }
          for await (const sample of sink.samplesAtTimestamps(moments())) yield sample && new SampleFrame(sample);
        },
        close: () => input.dispose(),
      };
    }
  } catch (error) {
    input.dispose();
    throw error;
  }
  input.dispose();
  if (typeof document === 'undefined') throw new NeedsPageDecoderError('This browser can’t decode the video.');
  const { openWithPlayer } = await import('./openWithPlayer');
  return openWithPlayer(file);
}

class SampleFrame implements PictureFrame {
  readonly width: number;
  readonly height: number;
  private readonly sample: VideoSample;
  constructor(sample: VideoSample) {
    this.sample = sample;
    this.width = sample.displayWidth;
    this.height = sample.displayHeight;
  }
  draw(context: Context2D, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number) {
    this.sample.draw(context, sx, sy, sw, sh, dx, dy, dw, dh);
  }
  close() {
    this.sample.close();
  }
}

export class BitmapFrame implements PictureFrame {
  readonly width: number;
  readonly height: number;
  private readonly image: ImageBitmap | VideoFrame;
  private readonly keep: boolean;
  /** `size` is given when the image was scaled down. `keep` is for an image that is used again. */
  constructor(image: ImageBitmap | VideoFrame, size?: { width: number; height: number }, keep = false) {
    this.image = image;
    this.keep = keep;
    const own = 'displayWidth' in image ? { width: image.displayWidth, height: image.displayHeight } : image;
    this.width = size?.width ?? own.width;
    this.height = size?.height ?? own.height;
  }
  draw(context: Context2D, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number) {
    const image = this.image;
    const [width, height] = 'displayWidth' in image ? [image.displayWidth, image.displayHeight] : [image.width, image.height];
    const [x, y] = [width / this.width, height / this.height];
    context.drawImage(image, sx * x, sy * y, sw * x, sh * y, dx, dy, dw, dh);
  }
  close() {
    if (!this.keep) this.image.close();
  }
}

/** A copy that does not hold on to the decoder, which can only have a few frames in use. */
export async function copyOf(picture: PictureFrame, maxSide = MAX_IMAGE_SIDE): Promise<PictureFrame> {
  const scale = Math.min(1, maxSide / Math.max(picture.width, picture.height));
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(picture.width * scale)), Math.max(1, Math.round(picture.height * scale)));
  const context = canvas.getContext('2d');
  if (context) picture.draw(context, 0, 0, picture.width, picture.height, 0, 0, canvas.width, canvas.height);
  return new BitmapFrame(canvas.transferToImageBitmap(), picture);
}

async function openImage(file: Blob): Promise<PictureSource> {
  let bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('This image can’t be shown by this browser.');
  });
  const size = { width: bitmap.width, height: bitmap.height };
  const scale = MAX_IMAGE_SIDE / Math.max(size.width, size.height);
  if (scale < 1) {
    const small = await createImageBitmap(bitmap, { resizeWidth: Math.round(size.width * scale), resizeHeight: Math.round(size.height * scale), resizeQuality: 'high' });
    bitmap.close();
    bitmap = small;
  }
  const frame = new BitmapFrame(bitmap, size, true);
  return {
    frameAt: () => Promise.resolve(frame),
    async *frames(times) {
      // Only their number matters: an image looks the same at any time.
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      for await (const _ of times) yield frame;
    },
    close: () => bitmap.close(),
  };
}

/** Browsers show very short GIF frames for a tenth of a second. */
const gifFrameSeconds = (duration: number | null) => (duration && duration > 10_000 ? duration / 1e6 : 0.1);
const MAX_ANIMATION_FRAMES = 2000;

/** A GIF that moves. It repeats for as long as the clip lasts. Undefined when it has a single frame. */
async function openAnimation(file: Blob): Promise<PictureSource | undefined> {
  const decoder = new ImageDecoder({ data: await file.arrayBuffer(), type: file.type });
  try {
    await decoder.completed;
    await decoder.tracks.ready;
    const count = Math.min(MAX_ANIMATION_FRAMES, decoder.tracks.selectedTrack?.frameCount ?? 1);
    if (count < 2) {
      decoder.close();
      return undefined;
    }
    const ends: number[] = [];
    for (let frameIndex = 0; frameIndex < count; frameIndex++) {
      const { image } = await decoder.decode({ frameIndex });
      ends.push((ends.at(-1) ?? 0) + gifFrameSeconds(image.duration));
      image.close();
    }
    const length = ends.at(-1) as number;
    const frameAt = async (seconds: number) => {
      const time = seconds % length;
      const { image } = await decoder.decode({ frameIndex: Math.max(0, ends.findIndex((end) => end > time)) });
      return new BitmapFrame(image);
    };
    return {
      repeats: true,
      frameAt,
      async *frames(times) {
        for await (const time of times) yield await frameAt(time);
      },
      close: () => decoder.close(),
    };
  } catch (error) {
    decoder.close();
    console.warn('Shown without movement', error);
    return undefined;
  }
}
