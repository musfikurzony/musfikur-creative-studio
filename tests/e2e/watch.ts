import { readFile } from 'node:fs/promises';
import type { Download, Page } from '@playwright/test';

/** On the page of the Export Center, with the settings as they are. */
export async function exportNow(page: Page): Promise<Download> {
  const saved = page.waitForEvent('download');
  await page.getByRole('main').getByRole('button', { name: /^Export (MP4|WebM)$/ }).click();
  return saved;
}

/** Opens a finished file in the browser's own player, without help from the app, and looks at some moments of it. */
export async function watch(page: Page, download: Download, times: number[]) {
  const data = (await readFile(await download.path())).toString('base64');
  return page.evaluate(
    async ([data, times]) => {
      const bytes = Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0));
      const video = document.createElement('video');
      video.muted = true;
      const loaded = new Promise((resolve, reject) => {
        video.onloadeddata = resolve;
        video.onerror = () => reject(new Error(video.error?.message));
      });
      video.src = URL.createObjectURL(new Blob([bytes], { type: 'video/mp4' }));
      await loaded;
      const canvas = new OffscreenCanvas(160, 90);
      const context = canvas.getContext('2d', { willReadFrequently: true })!;
      const frames: { number: number; pixels: number[] }[] = [];
      for (const time of times) {
        const there = new Promise((resolve) => (video.onseeked = resolve));
        // The new picture can come a little after the jump. When it is the same one, nothing comes.
        const shown = new Promise((resolve) => video.requestVideoFrameCallback(resolve));
        video.currentTime = time;
        await there;
        await Promise.race([shown, new Promise((resolve) => setTimeout(resolve, 500))]);
        context.drawImage(video, 0, 0, 160, 90);
        const { data } = context.getImageData(0, 0, 160, 90);
        const red = (x: number) => data[(45 * 160 + Math.floor(x * 160)) * 4]!;
        frames.push({ number: Array.from({ length: 8 }, (_, bit) => (red((bit + 0.5) / 8) > 128 ? 2 ** bit : 0)).reduce((a, b) => a + b), pixels: [...data] });
      }
      return { size: [video.videoWidth, video.videoHeight], seconds: video.duration, frames };
    },
    [data, times] as const,
  );
}

/** The preview as it is now, as red, green and blue of 160 by 90 points. */
export const previewPixels = (page: Page) =>
  page.evaluate(() => window.pixels(Array.from({ length: 160 * 90 }, (_, i) => [((i % 160) + 0.5) / 160, (Math.floor(i / 160) + 0.5) / 90] as [number, number])).flat());

/** How different a frame of a file is from the preview, on average, from 0 to 255. */
export const unlike = (frame: number[], preview: number[]): number => {
  const film = frame.filter((_, i) => i % 4 !== 3);
  return film.reduce((sum, value, i) => sum + Math.abs(value - preview[i]!), 0) / film.length;
};
