import type { Project } from '@/core/project/schema';
import { frameToMicros, microsToFrame, micros } from '@/core/time/micros';
import { layersAt, type Layer } from '@/core/timeline/picture';
import { clipEnd, timelineDuration, type Clip } from '@/core/timeline/timeline';
import { tracksOf } from '@/core/timeline/tracks';
import { ClipFrames } from './ClipFrames';
import { drawLayer } from './drawLayer';
import type { PictureSource } from './openPicture';

export type PreviewProject = Pick<Project, 'clips' | 'tracks' | 'settings'>;

/** A picture under the playhead, with the size of its file. */
export interface VisiblePicture {
  clipId: string;
  width: number;
  height: number;
}

export interface PreviewClock {
  /** Where the sound is, in microseconds. */
  getPosition(): number;
  /** Whether time is moving. */
  isPlaying(): boolean;
}

/** Clips are opened this early, so that a cut does not have to wait for a decoder. */
const AHEAD = 1_000_000;
/** How long the previous picture may stay when the next one is late, instead of showing black. */
const PATIENCE_MS = 600;

/**
 * Shows the picture of the timeline on a canvas.
 *
 * It never keeps time itself. For every frame of the screen it asks where the sound is and shows the project
 * frame that belongs there. When decoding is slow it leaves frames out, but never falls behind the sound.
 *
 * This class knows nothing about React or stores.
 */
export class PreviewPlayer {
  private readonly canvas: HTMLCanvasElement;
  private readonly openSource: (assetId: string) => Promise<PictureSource>;
  private readonly clock: PreviewClock;
  private readonly onProblems: (problems: ReadonlyMap<string, unknown>) => void;
  private readonly onVisible: (visible: VisiblePicture[]) => void;
  private visible = '[]';
  private project: PreviewProject;
  private readonly sources = new Map<string, Promise<PictureSource>>();
  private readonly clips = new Map<string, ClipFrames>();
  private animation = 0;
  private lastFrame = -1;
  private painted = '';
  /** Whether the canvas shows exactly what it should. */
  private settled = false;
  private waitingSince: number | undefined;
  private problems = '';

  constructor(
    canvas: HTMLCanvasElement,
    project: PreviewProject,
    openSource: (assetId: string) => Promise<PictureSource>,
    clock: PreviewClock,
    /** Called with the clips under the playhead that cannot be shown, when that changes. */
    onProblems: (problems: ReadonlyMap<string, unknown>) => void,
    /** Called with what is under the playhead, from back to front, when that changes. */
    onVisible: (visible: VisiblePicture[]) => void,
  ) {
    this.canvas = canvas;
    this.project = project;
    this.openSource = openSource;
    this.clock = clock;
    this.onProblems = onProblems;
    this.onVisible = onVisible;
    const tick = () => {
      this.update();
      this.animation = requestAnimationFrame(tick);
    };
    tick();
  }

  setProject(project: PreviewProject): void {
    this.project = project;
    const byId = new Map(project.clips.map((clip) => [clip.id, clip]));
    for (const [id, frames] of this.clips) {
      const clip = byId.get(id);
      if (clip && clip.assetId === frames.assetId) frames.setClip(clip, project.settings.frameRate);
      else this.drop(id, frames);
    }
    const used = new Set(project.clips.map((clip) => clip.assetId));
    for (const [id, source] of this.sources) {
      if (used.has(id)) continue;
      this.sources.delete(id);
      source.then((s) => s.close()).catch(() => undefined);
    }
    this.painted = '';
  }

  /** The canvas holds as many pixels as the screen shows, never more than the project has. */
  resize(width: number, height: number): void {
    const { canvas } = this.project.settings;
    const scale = Math.min(1, width / canvas.width, height / canvas.height);
    const size = [Math.max(1, Math.round(canvas.width * scale)), Math.max(1, Math.round(canvas.height * scale))] as const;
    if (this.canvas.width === size[0] && this.canvas.height === size[1]) return;
    [this.canvas.width, this.canvas.height] = size;
    this.painted = '';
    this.update();
  }

  dispose(): void {
    cancelAnimationFrame(this.animation);
    for (const [id, frames] of this.clips) this.drop(id, frames);
    for (const source of this.sources.values()) source.then((s) => s.close()).catch(() => undefined);
    this.sources.clear();
  }

  private frameNow = (): number => {
    const { frameRate } = this.project.settings;
    // At the very end, the last frame stays.
    const last = Math.max(0, timelineDuration(this.project) - 1);
    return microsToFrame(micros(Math.min(this.clock.getPosition(), last)), frameRate);
  };

  private update() {
    const { frameRate } = this.project.settings;
    const frame = this.frameNow();
    const playing = this.clock.isPlaying();
    if (!playing && this.settled && this.painted !== '' && frame === this.lastFrame) return;
    const time = frameToMicros(frame, frameRate);
    // Rounding a frame to its start could step just before the clip that begins there.
    const layers = layersAt(this.project, Math.min(time + 1, Math.max(0, timelineDuration(this.project) - 1)));
    const jumpedBack = frame < this.lastFrame;
    this.lastFrame = frame;

    const needed = new Set(layers.map(({ clip }) => clip.id));
    for (const { clip } of layers) {
      const frames = this.framesOf(clip);
      if (jumpedBack || !playing) frames.stop();
      if (playing) frames.play(frame);
      else frames.show(frame);
    }
    if (playing) {
      for (const clip of this.comingUp(time)) {
        needed.add(clip.id);
        const frames = this.framesOf(clip);
        if (jumpedBack) frames.stop();
        frames.play(microsToFrame(clip.start, frameRate));
      }
    }
    for (const [id, frames] of this.clips) if (!needed.has(id)) this.drop(id, frames);
    this.paint(frame, layers);
    this.report(layers);
  }

  private comingUp(time: number): Clip[] {
    const visible = new Set(tracksOf(this.project, 'video').filter((track) => !track.hidden).map((track) => track.id));
    return this.project.clips.filter((clip) => visible.has(clip.trackId) && clip.start > time && clip.start <= time + AHEAD && clipEnd(clip) > time);
  }

  private framesOf(clip: Clip): ClipFrames {
    let frames = this.clips.get(clip.id);
    if (!frames) {
      frames = new ClipFrames(clip, this.sourceOf(clip.assetId ?? ''), this.project.settings.frameRate, this.frameNow);
      this.clips.set(clip.id, frames);
    }
    return frames;
  }

  private sourceOf(assetId: string): Promise<PictureSource> {
    let source = this.sources.get(assetId);
    if (!source) {
      source = this.openSource(assetId);
      this.sources.set(assetId, source);
      // Do not remember a failure: the file may be replaced.
      source.catch(() => this.sources.delete(assetId));
    }
    return source;
  }

  private drop(id: string, frames: ClipFrames) {
    frames.close();
    this.clips.delete(id);
  }

  private paint(frame: number, layers: readonly Layer[]) {
    const pictures = layers.map(({ clip }) => {
      const frames = this.clips.get(clip.id);
      return { found: frames?.at(frame), failed: frames?.error !== undefined };
    });
    this.settled = false;
    const missing = pictures.some(({ found, failed }) => !found && !failed);
    if (missing) {
      this.waitingSince ??= performance.now();
      if (performance.now() - this.waitingSince < PATIENCE_MS) {
        // The picture on the canvas is an older one.
        this.canvas.dataset['settled'] = 'false';
        this.painted = '';
        return;
      }
    } else this.waitingSince = undefined;

    const exact = pictures.every(({ found, failed }) => failed || found?.exact);
    const visible = layers.flatMap(({ clip }, index) => {
      const picture = pictures[index]?.found?.picture;
      return picture ? [{ clipId: clip.id, width: picture.width, height: picture.height }] : [];
    });
    if (JSON.stringify(visible) !== this.visible) {
      this.visible = JSON.stringify(visible);
      this.onVisible(visible);
    }
    const key = [frame, exact, ...pictures.map(({ found }) => found?.frame)].join();
    // Nothing new since the last time. This is what happens most while paused.
    this.settled = pictures.every(({ found, failed }) => failed || (found?.exact && found.frame === frame));
    if (key === this.painted) return;
    this.painted = key;
    const context = this.canvas.getContext('2d', { alpha: false });
    if (!context) return;
    const { canvas } = this.project.settings;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.globalAlpha = 1;
    context.fillStyle = '#000';
    context.fillRect(0, 0, this.canvas.width, this.canvas.height);
    context.setTransform(this.canvas.width / canvas.width, 0, 0, this.canvas.height / canvas.height, 0, 0);
    context.imageSmoothingQuality = 'high';
    for (const [index, layer] of layers.entries()) {
      const picture = pictures[index]?.found?.picture;
      if (picture) drawLayer(context, canvas, layer, picture);
    }
    // For tests, and to see at a glance whether the picture has settled.
    this.canvas.dataset['frame'] = String(frame);
    this.canvas.dataset['settled'] = String(exact);
  }

  private report(layers: readonly Layer[]) {
    const problems = new Map(layers.flatMap(({ clip }) => {
      const error = this.clips.get(clip.id)?.error;
      return error === undefined ? [] : [[clip.assetId ?? '', error] as const];
    }));
    const key = [...problems.keys()].join();
    if (key === this.problems) return;
    this.problems = key;
    this.onProblems(problems);
  }
}
