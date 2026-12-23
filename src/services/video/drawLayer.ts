import { geometryOf, type Size } from '@/core/timeline/placement';
import type { Layer } from '@/core/timeline/picture';
import type { Context2D, PictureFrame } from './openPicture';

/** Draws one clip in canvas coordinates of the project. Used by the preview, and later by video export. */
export function drawLayer(context: Context2D, canvas: Size, { clip, opacity }: Layer, picture: PictureFrame): void {
  const { source, centerX, centerY, width, height, rotation } = geometryOf(canvas, picture, clip.picture);
  context.save();
  context.globalAlpha = opacity * clip.picture.opacity;
  context.translate(centerX, centerY);
  context.rotate((rotation * Math.PI) / 180);
  context.scale(clip.picture.flipX ? -1 : 1, clip.picture.flipY ? -1 : 1);
  picture.draw(context, source.x, source.y, source.width, source.height, -width / 2, -height / 2, width, height);
  context.restore();
}
