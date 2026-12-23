import type { Size } from '@/core/timeline/placement';
import { paramOf, templateOf } from '@/core/visualizer/registry';
import type { VisualSettings } from '@/core/visualizer/settings';
import type { SceneSound } from '@/core/visualizer/sound';
import type { Scene } from '@/core/visualizer/template';
import { fontFamily } from '../video/fonts';
import type { Context2D, PictureFrame } from '../video/openPicture';

export interface SceneMoment {
  frame: number;
  framesPerSecond: number;
  /** When the clip begins, in seconds. */
  start: number;
}

const channels = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as [number, number, number];

/** Goes from the first color over the second to the third. */
function mixer(colors: VisualSettings['colors']) {
  const parts = colors.map(channels);
  return (position: number, opacity = 1): string => {
    const at = Math.max(0, Math.min(1, position)) * 2;
    const index = Math.min(1, Math.floor(at));
    const [from, to] = [parts[index], parts[index + 1]] as [[number, number, number], [number, number, number]];
    const [r, g, b] = from.map((value, i) => Math.round(value + ((to[i] as number) - value) * (at - index)));
    return `rgb(${r} ${g} ${b} / ${Math.max(0, Math.min(1, opacity))})`;
  };
}

/** Draws in the units of the project's canvas. The caller has set the scale. */
function drawScene(context: Context2D, size: Size, settings: VisualSettings, moment: SceneMoment, sound: SceneSound, picture: PictureFrame | undefined) {
  const template = templateOf(settings.template);
  if (!template) return;
  const time = moment.frame / moment.framesPerSecond;
  const mix = mixer(settings.colors);
  const scene: Scene = {
    context,
    ...size,
    ...moment,
    time,
    since: time - moment.start,
    clock: time * settings.speed,
    sound,
    settings,
    param: (key) => paramOf(settings, key),
    mix,
    color: (position, level = 0) => mix(settings.colorBy === 'level' ? level : position),
    image: (x, y, side) => {
      if (!picture) return false;
      const part = Math.min(picture.width, picture.height);
      picture.draw(context, (picture.width - part) / 2, (picture.height - part) / 2, part, part, x, y, side, side);
      return true;
    },
    font: (pixels) => `700 ${pixels}px ${fontFamily(settings.words.font)}`,
  };
  context.save();
  template.draw(scene);
  context.restore();
}

/** Each is half as large as the one before. The light of the small ones reaches further. */
const GLOW_LEVELS = 5;

/** Draws visualizers. Keeps the surfaces it works on, so that they are not made anew for every frame. */
export class ScenePainter {
  private readonly surfaces: OffscreenCanvas[] = [];

  /** The scene as a picture of the size of the project's canvas. It is drawn when it is needed, at the size that is needed. */
  frame(size: Size, settings: VisualSettings, moment: SceneMoment, sound: SceneSound, picture: PictureFrame | undefined): PictureFrame {
    return {
      ...size,
      draw: (context, sx, sy, sw, sh, dx, dy, dw, dh) => {
        const { a, b } = context.getTransform();
        // As many pixels as are going to be seen.
        const scale = Math.min(1, Math.hypot(a, b) * (dw / sw));
        const [width, height] = [Math.max(1, Math.round(size.width * scale)), Math.max(1, Math.round(size.height * scale))];
        const [surface, inner] = this.surface(0, width, height);
        inner.setTransform(width / size.width, 0, 0, height / size.height, 0, 0);
        drawScene(inner, size, settings, moment, sound, picture);
        const [kx, ky] = [width / size.width, height / size.height];
        context.imageSmoothingQuality = 'high';
        const light = settings.glow > 0 ? this.glow(surface, width, height) : undefined;
        const shine = (strength: number) => {
          if (!light) return;
          context.save();
          context.globalCompositeOperation = 'lighter';
          context.globalAlpha *= strength * settings.glow;
          context.drawImage(light, (sx / size.width) * light.width, (sy / size.height) * light.height, (sw / size.width) * light.width, (sh / size.height) * light.height, dx, dy, dw, dh);
          context.restore();
        };
        // Mostly behind the shapes, so that they keep their colors instead of turning white.
        shine(1);
        context.drawImage(surface, sx * kx, sy * ky, sw * kx, sh * ky, dx, dy, dw, dh);
        shine(0.15);
      },
      close: () => undefined,
    };
  }

  /** Light around bright parts: small copies of the picture, enlarged and laid over each other. */
  private glow(surface: OffscreenCanvas, width: number, height: number): OffscreenCanvas {
    let from = surface;
    const steps: OffscreenCanvas[] = [];
    for (let level = 1; level <= GLOW_LEVELS; level++) {
      // Always the same share of the picture, so that the light is as wide in a small preview as in a large video.
      const [w, h] = [Math.max(1, Math.round((width / height) * (540 / 2 ** level))), Math.max(1, Math.round(540 / 2 ** level))];
      const [smaller, context] = this.surface(level, w, h);
      context.imageSmoothingQuality = 'high';
      context.drawImage(from, 0, 0, w, h);
      steps.push((from = smaller));
    }
    for (let level = GLOW_LEVELS - 1; level >= 1; level--) {
      const [target, small] = [steps[level - 1], steps[level]] as [OffscreenCanvas, OffscreenCanvas];
      const context = target.getContext('2d');
      if (!context) break;
      context.globalCompositeOperation = 'lighter';
      context.drawImage(small, 0, 0, target.width, target.height);
      context.globalCompositeOperation = 'source-over';
    }
    return steps[0] as OffscreenCanvas;
  }

  private surface(index: number, width: number, height: number): [OffscreenCanvas, OffscreenCanvasRenderingContext2D] {
    const canvas = (this.surfaces[index] ??= new OffscreenCanvas(width, height));
    // Setting the size also clears it.
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    const context = canvas.getContext('2d');
    if (!context) throw new Error('The visualizer can’t be drawn by this browser.');
    context.resetTransform();
    context.clearRect(0, 0, width, height);
    return [canvas, context];
  }
}
