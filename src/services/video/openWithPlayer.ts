import { BitmapFrame, type PictureSource } from './openPicture';

/**
 * For videos that only the browser's own player can decode. It jumps from frame to frame, which is slower than
 * decoding them in a row, so playback may skip frames. The frames that are shown are the right ones.
 */
export async function openWithPlayer(file: Blob): Promise<PictureSource> {
  const video = document.createElement('video');
  const url = URL.createObjectURL(file);
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  const close = () => {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  };
  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new Error('This browser can’t decode the video. Convert it to an H.264 MP4 file and import that.'));
      video.src = url;
    });
    if (video.videoWidth === 0) throw new Error('This browser can only play the sound of this video.');
  } catch (error) {
    close();
    throw error;
  }

  const jump = (seconds: number) =>
    new Promise<void>((resolve, reject) => {
      const target = Math.max(0, Math.min(seconds, video.duration - 0.001));
      if (Math.abs(video.currentTime - target) < 1e-4) return resolve();
      video.onseeked = () => resolve();
      video.onerror = () => reject(new Error('The video can’t be read.'));
      video.currentTime = target;
    });

  /** The player can only be in one place at a time. */
  let turn: Promise<unknown> = Promise.resolve();
  const frameAt = (seconds: number) => {
    const frame = turn.then(async () => {
      await jump(seconds);
      return new BitmapFrame(await createImageBitmap(video));
    });
    turn = frame.catch(() => undefined);
    return frame;
  };
  return {
    frameAt,
    async *frames(times) {
      for await (const time of times) yield await frameAt(time);
    },
    close,
  };
}
