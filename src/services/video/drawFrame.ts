import { isPlainLook } from '@/core/color/look';
import { geometryOf, type Size } from '@/core/timeline/placement';
import type { Layer } from '@/core/timeline/picture';
import { lutColors } from '@/core/timeline/edit';
import type { Project } from '@/core/project/schema';
import { LookRenderer, type LutTable } from './LookRenderer';
import type { Context2D, PictureFrame } from './openPicture';

export interface PaintedLayer {
  layer: Layer;
  picture: PictureFrame;
}

/** Larger textures are refused by some graphics cards. */
const MAX_SIDE = 4096;

/**
 * Draws frames of a project. The preview, saved images and finished videos all come from here, so they look the same.
 * Everything is measured in the project's canvas, whatever the size of the picture that is made.
 */
export class FramePainter {
  private looks: LookRenderer | undefined;
  private looksFailed = false;
  private scratch: OffscreenCanvas | undefined;
  private readonly luts = new Map<string, LutTable>();

  draw(context: Context2D, { settings, luts }: Pick<Project, 'settings' | 'luts'>, layers: readonly PaintedLayer[]): void {
    const { canvas } = settings;
    const { width, height } = context.canvas;
    context.resetTransform();
    context.globalAlpha = 1;
    context.fillStyle = '#000';
    context.fillRect(0, 0, width, height);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.setTransform(width / canvas.width, 0, 0, height / canvas.height, 0, 0);
    for (const { layer, picture } of layers) this.drawLayer(context, canvas, luts, layer, picture);
  }

  private drawLayer(context: Context2D, canvas: Size, luts: Project['luts'], { clip, picture: place, motion, isTransition, written }: Layer, picture: PictureFrame) {
    const { source, centerX, centerY, width, height, rotation } = geometryOf(canvas, picture, place);
    const opacity = place.opacity * motion.opacity;
    if (opacity <= 0 || written <= 0 || width <= 0 || height <= 0) return;
    context.save();
    context.globalAlpha = opacity;
    context.translate(motion.x * canvas.width, motion.y * canvas.height);
    if (isTransition) {
      // The whole canvas takes part, so black around a picture belongs to it.
      reveal(context, motion.reveal, 0, 0, canvas.width, canvas.height);
      context.translate(canvas.width / 2, canvas.height / 2);
      context.scale(motion.scale, motion.scale);
      context.translate(-canvas.width / 2, -canvas.height / 2);
    }
    context.translate(centerX, centerY);
    context.rotate((rotation * Math.PI) / 180);
    if (!isTransition) {
      context.scale(motion.scale, motion.scale);
      reveal(context, motion.reveal, -width / 2, -height / 2, width, height);
    }
    context.scale(place.flipX ? -1 : 1, place.flipY ? -1 : 1);
    const changed = clip.text || isPlainLook(clip.look) ? undefined : this.withLook(context, luts, clip.look, picture, source, width);
    if (changed) context.drawImage(changed, -width / 2, -height / 2, width, height);
    else picture.draw(context, source.x, source.y, source.width, source.height, -width / 2, -height / 2, width, height);
    context.restore();
  }

  /** The picture with its colors changed, about as large as it is going to be drawn. */
  private withLook(context: Context2D, luts: Project['luts'], look: Layer['clip']['look'], picture: PictureFrame, source: { x: number; y: number; width: number; height: number }, width: number) {
    const looks = this.getLooks();
    if (!looks) return undefined;
    const { a, b } = context.getTransform();
    const wanted = Math.hypot(a, b) * (width / source.width);
    const scale = Math.min(1, wanted, MAX_SIDE / source.width, MAX_SIDE / source.height);
    const size = { width: Math.max(1, Math.round(source.width * scale)), height: Math.max(1, Math.round(source.height * scale)) };
    const scratch = (this.scratch ??= new OffscreenCanvas(1, 1));
    // Setting the size also clears it.
    Object.assign(scratch, size);
    const inner = scratch.getContext('2d');
    if (!inner) return undefined;
    inner.imageSmoothingQuality = 'high';
    picture.draw(inner, source.x, source.y, source.width, source.height, 0, 0, size.width, size.height);
    return looks.apply(scratch, look, this.lutFor(luts, look.lut?.id));
  }

  private getLooks(): LookRenderer | undefined {
    // The system may take the graphics card away, for example when the computer sleeps.
    if (this.looks?.isLost) this.looks = undefined;
    if (this.looks || this.looksFailed) return this.looks;
    try {
      this.looks = new LookRenderer();
    } catch (error) {
      console.warn('Pictures are shown without color effects', error);
      this.looksFailed = true;
    }
    return this.looks;
  }

  private lutFor(luts: Project['luts'], id: string | undefined): LutTable | undefined {
    if (id === undefined) return undefined;
    let table = this.luts.get(id);
    const lut = table ? undefined : luts.find((other) => other.id === id);
    if (lut) this.luts.set(id, (table = { id, size: lut.size, colors: lutColors(lut) }));
    return table;
  }

  dispose(): void {
    this.looks?.dispose();
    this.looks = undefined;
  }
}

function reveal(context: Context2D, area: Layer['motion']['reveal'], x: number, y: number, width: number, height: number) {
  if (!area) return;
  context.beginPath();
  if ('circle' in area) context.arc(x + width / 2, y + height / 2, (area.circle * Math.hypot(width, height)) / 2, 0, 2 * Math.PI);
  else context.rect(x + area.left * width, y + area.top * height, width * (1 - area.left - area.right), height * (1 - area.top - area.bottom));
  context.clip();
}
