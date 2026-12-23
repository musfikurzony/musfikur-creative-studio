import type { Project } from '@/core/project/schema';
import { clipEnd, hasSound, timelineDuration, type Clip } from '@/core/timeline/timeline';
import { paramOf, templateOf } from '@/core/visualizer/registry';
import type { VisualSettings } from '@/core/visualizer/settings';
import { MAX_FALL, SoundEye } from '@/core/visualizer/sound';
import type { MixSource } from '../audio/MixRenderer';
import { isFontReady, loadFont } from '../video/fonts';
import type { PictureFrame, PictureSource } from '../video/openPicture';
import { ScenePainter } from './drawScene';
import { SoundParts } from './SoundParts';

export type VisualProject = Pick<Project, 'clips' | 'tracks' | 'effects' | 'settings'>;
export type LoadMix = (part: { source: MixSource; range: { start: number; end: number }; sampleRate: number }) => Promise<Float32Array>;

type VisualClip = Clip & { visual: VisualSettings };
export const isVisual = (clip: Clip): clip is VisualClip => clip.visual !== null;

/** The mix, or one track as it is before mixing, so that a visualizer can follow a track nobody hears. */
function heardBy(project: VisualProject, trackId: string | null): MixSource {
  const track = trackId === null ? undefined : project.tracks.find(({ id }) => id === trackId);
  const clips = project.clips.filter((clip) => hasSound(clip) && (!track || clip.trackId === track.id));
  if (!track) return { tracks: project.tracks, clips, effects: project.effects };
  return { tracks: [{ ...track, muted: false, solo: false, volume: 0, pan: 0 }], clips, effects: [] };
}

/** Changes when, and only when, the sound does. */
const soundKey = ({ tracks, clips, effects }: MixSource, rate: number) =>
  JSON.stringify([
    rate,
    tracks.map(({ id, muted, solo, volume, pan }) => [id, muted, solo, volume, pan]),
    clips.map((c) => [c.trackId, c.assetId, c.start, c.duration, c.sourceStart, c.fadeIn, c.fadeOut, c.reversed, c.gain, c.speed, c.keepPitch, c.pitch, c.keys.filter((key) => key.property === 'gain')]),
    effects,
  ]);

interface StoredImage {
  frame?: PictureFrame;
  error?: unknown;
  ready: Promise<void>;
}

interface Eye {
  visual: VisualSettings;
  parts: SoundParts;
  sound: SoundEye;
}

/**
 * Makes the pictures of visualizer clips. The preview, saved images and finished videos all use it, so they agree.
 * It works out each frame from the project's sound itself and not from what the speakers play, so it also works
 * while playback is stopped and when a video is made faster or slower than it plays.
 */
export class Visuals {
  private project: VisualProject;
  private readonly loadMix: LoadMix;
  private readonly openSource: (assetId: string) => Promise<PictureSource>;
  private readonly painter = new ScenePainter();
  private readonly sounds = new Map<string | null, { key: string; parts: SoundParts }>();
  private readonly eyes = new Map<string, Eye>();
  private readonly images = new Map<string, StoredImage>();

  constructor(project: VisualProject, loadMix: LoadMix, openSource: (assetId: string) => Promise<PictureSource>) {
    this.project = project;
    this.loadMix = loadMix;
    this.openSource = openSource;
  }

  setProject(project: VisualProject): void {
    const { clips, tracks, effects, settings } = this.project;
    this.project = project;
    const ids = new Set(project.clips.filter(isVisual).map(({ id }) => id));
    for (const id of this.eyes.keys()) if (!ids.has(id)) this.eyes.delete(id);
    const images = new Set(project.clips.map(({ visual }) => visual?.imageId));
    for (const id of this.images.keys()) if (!images.has(id)) this.images.delete(id);
    if (clips === project.clips && tracks === project.tracks && effects === project.effects && settings === project.settings) return;
    if (settings.frameRate !== project.settings.frameRate) this.eyes.clear();
    for (const [source, { key, parts }] of this.sounds) {
      if (soundKey(heardBy(project, source), project.settings.sampleRate) === key) continue;
      parts.close();
      this.sounds.delete(source);
    }
  }

  private partsFor(trackId: string | null): SoundParts {
    const { sampleRate } = this.project.settings;
    const known = this.sounds.get(trackId);
    if (known) return known.parts;
    const source = heardBy(this.project, trackId);
    const parts = new SoundParts((range) => this.loadMix({ source, range, sampleRate }), sampleRate, timelineDuration(source));
    this.sounds.set(trackId, { key: soundKey(source, sampleRate), parts });
    return parts;
  }

  private get framesPerSecond() {
    const { num, den } = this.project.settings.frameRate;
    return num / den;
  }

  private eyeOf({ id, visual }: VisualClip): Eye {
    const parts = this.partsFor(visual.source);
    let eye = this.eyes.get(id);
    if (eye?.parts !== parts) this.eyes.set(id, (eye = { visual, parts, sound: new SoundEye(parts.read, this.project.settings.sampleRate, this.framesPerSecond, visual) }));
    if (eye.visual !== visual) {
      eye.visual = visual;
      eye.sound.set(visual);
    }
    return eye;
  }

  /** The seconds of sound that a frame depends on. */
  private reach({ visual }: VisualClip, frame: number): [number, number] {
    const time = frame / this.framesPerSecond;
    const reach = templateOf(visual.template)?.reach?.((key) => paramOf(visual, key));
    return [time - Math.max(MAX_FALL + 1, (reach?.before ?? 0) + 0.3), time + Math.max(0.25, reach?.after ?? 0)];
  }

  private imageOf(assetId: string): StoredImage {
    let image = this.images.get(assetId);
    if (!image) {
      const entry: StoredImage = { ready: Promise.resolve() };
      entry.ready = this.openSource(assetId)
        .then((source) => source.frameAt(0))
        .then(
          (frame) => void (frame && (entry.frame = frame)),
          (error: unknown) => void (entry.error = error),
        );
      this.images.set(assetId, (image = entry));
    }
    return image;
  }

  private needsFont = ({ template }: VisualSettings) => templateOf(template)?.uses?.includes('words') ?? false;
  private imageId = ({ template, imageId }: VisualSettings) => (templateOf(template)?.uses?.includes('image') ? imageId : null);

  /** Undefined while something is still being loaded. */
  frameOf(clip: VisualClip, frame: number): PictureFrame | undefined {
    const { visual } = clip;
    const { parts, sound } = this.eyeOf(clip);
    const reach = this.reach(clip, frame);
    const isReady = parts.has(...reach);
    if (!isReady) parts.prepare(...reach);
    const hasFont = !this.needsFont(visual) || isFontReady(visual.words.font, true);
    if (!hasFont) void loadFont(visual.words.font, true);
    const imageId = this.imageId(visual);
    const image = imageId === null ? undefined : this.imageOf(imageId);
    if ((!isReady && !parts.error) || !hasFont || (image && !image.frame && !image.error)) return undefined;
    const { canvas } = this.project.settings;
    return this.painter.frame(canvas, visual, { frame, framesPerSecond: this.framesPerSecond, start: clip.start / 1e6 }, sound.at(frame), image?.frame);
  }

  /** Loads the sound that comes next, for playback. Times in microseconds. */
  prepare(from: number, to: number): void {
    for (const clip of this.project.clips) {
      if (!isVisual(clip) || clip.start > to || clipEnd(clip) < from) continue;
      this.partsFor(clip.visual.source).prepare(from / 1e6, this.reach(clip, 0)[1] + to / 1e6);
    }
  }

  async whenReady(clip: VisualClip, frame: number): Promise<void> {
    const { visual } = clip;
    const imageId = this.imageId(visual);
    await Promise.all([
      this.partsFor(visual.source).whenReady(...this.reach(clip, frame)),
      this.needsFont(visual) && loadFont(visual.words.font, true),
      imageId !== null && this.imageOf(imageId).ready,
    ]);
  }

  errorOf({ visual }: VisualClip): unknown {
    const imageId = this.imageId(visual);
    return this.sounds.get(visual.source)?.parts.error ?? (imageId === null ? undefined : this.images.get(imageId)?.error);
  }

  dispose(): void {
    for (const { parts } of this.sounds.values()) parts.close();
    this.sounds.clear();
    this.eyes.clear();
    this.images.clear();
  }
}
