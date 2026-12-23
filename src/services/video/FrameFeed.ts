import type { FrameRate } from '@/core/time/micros';
import type { Clip } from '@/core/timeline/timeline';
import { secondsIn } from './ClipFrames';
import { copyOf, type PictureFrame, type PictureSource } from './openPicture';

/** Memory for the frames of a reversed clip that are held at once. */
const REVERSE_BYTES = 200_000_000;

/**
 * Every frame of one clip in order, for making a video. Unlike the preview, it never leaves one out and always gives
 * full quality, however long that takes.
 */
export class FrameFeed {
  private readonly pictures: AsyncGenerator<PictureFrame | null, void, undefined>;

  /** `times` are the moments on the timeline where the clip is seen. */
  constructor(clip: Clip, source: PictureSource, times: readonly number[], rate: FrameRate) {
    const seconds = times.map((time) => secondsIn(source, clip, time));
    this.pictures = clip.reversed && !clip.still && !source.repeats ? backwards(source, seconds, rate) : source.frames(each(seconds));
  }

  async next(): Promise<PictureFrame | null> {
    return (await this.pictures.next()).value ?? null;
  }

  /** Also closes the frames that were decoded ahead. */
  async close(): Promise<void> {
    await this.pictures.return();
  }
}

async function* each(times: readonly number[]) {
  yield* times;
}

/** Decodes a stretch forwards, keeps copies, and gives them in reverse. Decoders cannot run backwards. */
async function* backwards(source: PictureSource, seconds: readonly number[], rate: FrameRate) {
  let stretch = Math.max(2, Math.round(rate.num / rate.den / 4));
  for (let start = 0; start < seconds.length; ) {
    const part = seconds.slice(start, start + stretch);
    const kept: (PictureFrame | null)[] = [];
    try {
      for await (const picture of source.frames(each(part.toReversed()))) {
        kept.push(picture && (await copyOf(picture)));
        if (picture) stretch = Math.max(2, Math.min(60, Math.floor(REVERSE_BYTES / (picture.width * picture.height * 4))));
        picture?.close();
      }
      start += part.length;
      for (let picture = kept.pop(); picture !== undefined; picture = kept.pop()) yield picture;
    } finally {
      for (const picture of kept) picture?.close();
    }
  }
}
