import { frameToMicros, microsToFrame, type FrameRate, type Micros } from '@/core/time/micros';
import { sourceTimeAt } from '@/core/timeline/picture';
import { clipEnd, type Clip } from '@/core/timeline/timeline';
import { BitmapFrame, type PictureFrame, type PictureSource } from './openPicture';

/** Decoded frames waiting to be shown. A 4K frame takes about 12 MB. */
const READY = 4;
/** Frames asked for but not decoded yet. Decoders hold on to a few before they give the first one back. */
const UNDERWAY = 20;
/** Backwards, a stretch of frames is decoded forwards and then turned around. They are kept small. */
const REVERSE_FRAMES = 15;
const REVERSE_SIDE = 960;

interface Entry {
  /** Index on the project's timeline. */
  frame: number;
  picture: PictureFrame | null;
}

interface Run {
  stopped: boolean;
  /** Resumes whoever waits for room. */
  wake: (() => void) | undefined;
}

const timing = ({ assetId, start, duration, sourceStart, speed, reversed, still }: Clip) =>
  JSON.stringify([assetId, start, duration, sourceStart, speed, reversed, still]);

/** The frames of one clip, decoded a little ahead while playing, or one at a time while paused. */
export class ClipFrames {
  private clip: Clip;
  private rate: FrameRate;
  private readonly source: Promise<PictureSource>;
  private readonly getNow: () => number;
  private shown: Entry | undefined;
  /** Whether `shown` was decoded for the clip as it is now. */
  private current = false;
  private ready: Entry[] = [];
  private run: Run | undefined;
  private wanted: number | undefined;
  private fetching = false;
  private closed = false;
  error: unknown;

  /** `getNow` tells which frame of the timeline should be seen at this moment. */
  constructor(clip: Clip, source: Promise<PictureSource>, rate: FrameRate, getNow: () => number) {
    this.clip = clip;
    this.source = source;
    this.rate = rate;
    this.getNow = getNow;
    source.catch((error: unknown) => (this.error = error));
  }

  get assetId(): string | null {
    return this.clip.assetId;
  }

  /** After an edit. The last picture stays until the new one is there. */
  setClip(clip: Clip, rate: FrameRate): void {
    const same = timing(clip) === timing(this.clip) && rate.num === this.rate.num && rate.den === this.rate.den;
    this.clip = clip;
    this.rate = rate;
    if (same) return;
    this.stop();
    this.current = false;
  }

  /** The picture for a frame, as good as it is available. `exact` is false while the right one is on its way. */
  at(frame: number): { picture: PictureFrame | null; frame: number; exact: boolean } | undefined {
    while (this.ready[0] && this.ready[0].frame <= frame) this.replaceShown(this.ready.shift() as Entry);
    this.run?.wake?.();
    if (!this.shown) return undefined;
    // While playing, a frame that comes late is better than none.
    return { picture: this.shown.picture, frame: this.shown.frame, exact: this.current && (this.shown.frame === frame || (this.run !== undefined && this.shown.frame < frame)) };
  }

  /** While paused: gets one frame. When it is asked for others meanwhile, only the last one counts. */
  show(frame: number): void {
    this.stop();
    if (this.current && this.shown?.frame === frame) return;
    this.wanted = frame;
    if (!this.fetching) void this.fetch();
  }

  private async fetch() {
    this.fetching = true;
    try {
      const source = await this.source;
      while (this.wanted !== undefined && !this.closed) {
        const { wanted, clip } = this;
        this.wanted = undefined;
        const picture = await source.frameAt(this.secondsIn(source, wanted));
        if (this.closed || clip !== this.clip || this.run) picture?.close();
        else this.replaceShown({ frame: wanted, picture });
        if (!this.closed && clip !== this.clip && !this.run) this.wanted ??= wanted;
      }
    } catch (error) {
      if (!this.closed) this.error = error;
    } finally {
      this.fetching = false;
    }
  }

  /** Decodes ahead from a frame on. Does nothing when that is already going on. */
  play(from: number): void {
    if (this.run) return;
    this.wanted = undefined;
    const run: Run = { stopped: false, wake: undefined };
    this.run = run;
    const task = this.clip.reversed && !this.clip.still ? this.playBackwards(run, from) : this.playForwards(run, from);
    task.catch((error: unknown) => {
      if (!run.stopped) this.error = error;
    });
  }

  private async playForwards(run: Run, from: number) {
    const source = await this.source;
    const last = this.lastFrame();
    const asked: number[] = [];
    const next = this.until.bind(this);
    const { getNow } = this;
    const seconds = (frame: number) => this.secondsIn(source, frame);
    async function* times() {
      // When decoding cannot keep up, frames that are already late are left out.
      for (let frame = from; frame <= last; frame = Math.max(frame + 1, getNow())) {
        await next(run, () => asked.length < UNDERWAY);
        if (run.stopped) return;
        asked.push(frame);
        yield seconds(frame);
      }
    }
    for await (const picture of source.frames(times())) {
      const frame = asked.shift() as number;
      run.wake?.();
      if (run.stopped) {
        picture?.close();
        return;
      }
      this.ready.push({ frame, picture });
      await this.until(run, () => this.ready.length < READY);
      if (run.stopped) return;
    }
  }

  private async playBackwards(run: Run, from: number) {
    const source = await this.source;
    const last = this.lastFrame();
    for (let start = from; start <= last; ) {
      const frames = Array.from({ length: Math.min(REVERSE_FRAMES, last - start + 1) }, (_, index) => start + index);
      const part: Entry[] = [];
       
      const times = async function* (this: ClipFrames) {
        for (const frame of frames.toReversed()) yield this.secondsIn(source, frame);
      }.bind(this);
      for await (const picture of source.frames(times())) {
        const small = picture && !run.stopped ? await shrink(picture) : null;
        picture?.close();
        part.push({ frame: frames[frames.length - 1 - part.length] as number, picture: small });
        if (run.stopped) break;
      }
      if (run.stopped) {
        for (const { picture } of part) picture?.close();
        return;
      }
      this.ready.push(...part.reverse());
      await this.until(run, () => this.ready.length < REVERSE_FRAMES);
      if (run.stopped) return;
      start = Math.max(start + frames.length, this.getNow());
    }
  }

  /** Waits until there is room. Checked whenever a frame is shown. */
  private async until(run: Run, hasRoom: () => boolean): Promise<void> {
    while (!run.stopped && !hasRoom()) {
      await new Promise<void>((resolve) => {
        const before = run.wake;
        run.wake = () => {
          run.wake = undefined;
          before?.();
          resolve();
        };
      });
    }
  }

  stop(): void {
    const { run } = this;
    if (!run) return;
    this.run = undefined;
    run.stopped = true;
    run.wake?.();
    for (const { picture } of this.ready) picture?.close();
    this.ready = [];
  }

  /** Lets go of every decoded picture. */
  close(): void {
    this.stop();
    this.closed = true;
    this.shown?.picture?.close();
    this.shown = undefined;
  }

  private replaceShown(entry: Entry) {
    if (this.shown?.picture !== entry.picture) this.shown?.picture?.close();
    this.shown = entry;
    this.current = true;
  }

  private lastFrame = () => microsToFrame((clipEnd(this.clip) - 1) as Micros, this.rate);

  private secondsIn(source: PictureSource, frame: number): number {
    return secondsIn(source, this.clip, frameToMicros(frame, this.rate));
  }
}

/** Which moment of the file belongs to a time on the timeline, in seconds. */
export function secondsIn(source: PictureSource, clip: Clip, time: number): number {
  // A millisecond extra, because frame times are rounded.
  if (source.repeats) return Math.max(0, time - clip.start) / 1e6 + 0.001;
  return sourceTimeAt(clip, time) / 1e6;
}

async function shrink(picture: PictureFrame): Promise<PictureFrame> {
  const scale = Math.min(1, REVERSE_SIDE / Math.max(picture.width, picture.height));
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(picture.width * scale)), Math.max(1, Math.round(picture.height * scale)));
  const context = canvas.getContext('2d');
  if (context) picture.draw(context, 0, 0, picture.width, picture.height, 0, 0, canvas.width, canvas.height);
  return new BitmapFrame(await createImageBitmap(canvas), picture);
}
