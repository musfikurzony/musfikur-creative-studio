import { containBox, type Layer } from '@/core/timeline/picture';
import type { Context2D, PictureFrame } from './openPicture';

/** Draws one clip in canvas coordinates of the project. Used by the preview, and later by video export. */
export function drawLayer(context: Context2D, canvas: { width: number; height: number }, { opacity }: Layer, picture: PictureFrame): void {
  const box = containBox(canvas, picture);
  context.globalAlpha = opacity;
  picture.draw(context, 0, 0, picture.width, picture.height, box.x, box.y, box.width, box.height);
  context.globalAlpha = 1;
}
