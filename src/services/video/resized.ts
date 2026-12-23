import type { PictureFrame, PictureSource } from './openPicture';

/** A smaller copy that behaves like the original: it gives the original's size, and parts of it are found in the same places. */
export function resized(source: PictureSource, size: { width: number; height: number }): PictureSource {
  const wrap = (frame: PictureFrame | null): PictureFrame | null => {
    if (!frame) return null;
    const [x, y] = [frame.width / size.width, frame.height / size.height];
    return {
      ...size,
      draw: (context, sx, sy, sw, sh, dx, dy, dw, dh) => frame.draw(context, sx * x, sy * y, sw * x, sh * y, dx, dy, dw, dh),
      close: () => frame.close(),
    };
  };
  return {
    frameAt: async (seconds) => wrap(await source.frameAt(seconds)),
    async *frames(times) {
      for await (const frame of source.frames(times)) yield wrap(frame);
    },
    close: () => source.close(),
  };
}
