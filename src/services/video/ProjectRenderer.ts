import type { Project } from '@/core/project/schema';
import { frameToMicros, microsToFrame, micros } from '@/core/time/micros';
import { layersAt } from '@/core/timeline/picture';
import { clipEnd, timelineDuration, type Clip } from '@/core/timeline/timeline';
import { isVisual, Visuals, type LoadMix } from '../visualizer/Visuals';
import { secondsIn } from './ClipFrames';
import { FramePainter, type PaintedLayer } from './drawFrame';
import { loadFont } from './fonts';
import { FrameFeed } from './FrameFeed';
import type { Context2D, PictureFrame, PictureSource } from './openPicture';
import { TextFrame } from './TextFrame';

/** Draws frames of a project exactly and in full quality. Used for saved pictures and for videos. */
export class ProjectRenderer {
  private readonly project: Project;
  private readonly openStored: (assetId: string) => Promise<PictureSource>;
  /** One past the last frame of a video, or undefined to draw single frames. */
  private readonly end: number | undefined;
  private readonly painter = new FramePainter();
  private readonly visuals: Visuals;
  private readonly sources = new Map<string, Promise<PictureSource>>();
  /** Images that visualizers show. They stay open until the end. */
  private readonly images: PictureSource[] = [];
  private readonly feeds = new Map<string, FrameFeed>();
  private readonly last: number;

  constructor(project: Project, openStored: (assetId: string) => Promise<PictureSource>, loadMix: LoadMix, end?: number) {
    this.project = project;
    this.openStored = openStored;
    this.end = end;
    this.last = Math.max(0, timelineDuration(project) - 1);
    this.visuals = new Visuals(project, loadMix, async (assetId) => {
      const source = await openStored(assetId);
      this.images.push(source);
      return source;
    });
  }

  /** The start of the frame that is seen at a moment. */
  frameAt = (time: number): number => microsToFrame(micros(Math.max(0, Math.min(time, this.last))), this.project.settings.frameRate);

  /** Rounding a frame to its start could step just before the clip that begins there. */
  private moment = (frame: number) => Math.min(frameToMicros(frame, this.project.settings.frameRate) + 1, this.last);

  /** For a video, call it for every frame in order. */
  async draw(context: Context2D, frame: number): Promise<void> {
    const { project } = this;
    await this.letGo(this.moment(frame));
    const layers: PaintedLayer[] = [];
    try {
      for (const layer of layersAt(project, this.moment(frame))) {
        const { clip } = layer;
        let picture: PictureFrame | null | undefined;
        if (clip.text) {
          await loadFont(clip.text.font, clip.text.bold);
          picture = new TextFrame(clip.text, project.settings.canvas, layer.written);
        } else if (isVisual(clip)) {
          await this.visuals.whenReady(clip, frame);
          picture = this.visuals.frameOf(clip, frame);
        } else if (clip.assetId) picture = await this.pictureOf(clip, clip.assetId, frame);
        if (picture) layers.push({ layer, picture });
      }
      this.painter.draw(context, project, layers);
    } finally {
      for (const { picture } of layers) picture.close();
    }
  }

  private async pictureOf(clip: Clip, assetId: string, frame: number): Promise<PictureFrame | null> {
    const { frameRate } = this.project.settings;
    let opening = this.sources.get(assetId);
    if (!opening) this.sources.set(assetId, (opening = this.openStored(assetId)));
    const source = await opening;
    if (this.end === undefined) return source.frameAt(secondsIn(source, clip, frameToMicros(frame, frameRate)));
    let feed = this.feeds.get(clip.id);
    if (!feed) {
      const times: number[] = [];
      for (let next = frame; next < this.end && this.moment(next) < clipEnd(clip); next++) times.push(frameToMicros(next, frameRate));
      this.feeds.set(clip.id, (feed = new FrameFeed(clip, source, times, frameRate)));
    }
    return feed.next();
  }

  /** Closes what is not seen any more. A slide show can have hundreds of photos, too many to hold together. */
  private async letGo(time: number) {
    const { clips } = this.project;
    for (const [id, feed] of this.feeds) {
      if (clips.some((clip) => clip.id === id && clipEnd(clip) > time)) continue;
      this.feeds.delete(id);
      await feed.close();
    }
    for (const [assetId, source] of this.sources) {
      if (clips.some((clip) => clip.assetId === assetId && clipEnd(clip) > time)) continue;
      this.sources.delete(assetId);
      (await source).close();
    }
  }

  async close(): Promise<void> {
    for (const feed of this.feeds.values()) await feed.close().catch(() => undefined);
    for (const source of this.sources.values()) await source.then((s) => s.close()).catch(() => undefined);
    for (const image of this.images) image.close();
    this.painter.dispose();
    this.visuals.dispose();
  }
}
