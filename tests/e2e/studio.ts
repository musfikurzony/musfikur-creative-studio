import { readFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import { createProject } from './test';

type Files = Parameters<ReturnType<Page['getByTestId']>['setInputFiles']>[0];

export async function openAudioStudio(page: Page, files: Files, names: string[]) {
  await createProject(page, 'Song');
  await page.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name: 'Audio Studio' }).click();
  await page.getByTestId('audio-picker').setInputFiles(files);
  for (const [index, name] of names.entries()) {
    await page.getByRole('button', { name: `Add ${name} to timeline` }).click();
    await expect(clips(page)).toHaveCount(index + 1);
  }
}

export const clips = (page: Page) => page.locator('[data-clip-id]');
export const clock = (page: Page) => page.getByTestId('clock');
export const seconds = async (page: Page) => {
  const [minutes, rest] = ((await clock(page).textContent()) ?? '').trim().split(':');
  return Number(minutes) * 60 + Number(rest);
};
export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

export async function openVideoStudio(page: Page, files: Files, names: string[], format?: string) {
  await createProject(page, 'Film', format);
  await page.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name: 'Video Studio' }).click();
  await page.getByTestId('media-picker').setInputFiles(files);
  for (const [index, name] of names.entries()) {
    await page.getByRole('button', { name: `Add ${name} to timeline` }).click();
    await expect(clips(page)).toHaveCount(index + 1);
  }
}

declare global {
  interface Window {
    /** Colors of the preview at points given as fractions of its size. */
    pixels(points: [number, number][]): [number, number, number][];
    /** The frame number drawn in tests/fixtures/numbered.mp4: eight bars, one for each bit. */
    readNumber(): number;
  }
}

/** Lets tests look at what the preview shows. Call before opening the page. */
export const watchPreview = (page: Page) =>
  page.addInitScript(() => {
    const copy = document.createElement('canvas');
    copy.width = 160;
    copy.height = 90;
    const context = copy.getContext('2d', { willReadFrequently: true })!;
    window.pixels = (points) => {
      const preview = document.querySelector<HTMLCanvasElement>('[data-testid=preview]');
      // Not there yet, for example right after a reload.
      if (!preview) return points.map(() => [-1, -1, -1]);
      context.drawImage(preview, 0, 0, 160, 90);
      const { data } = context.getImageData(0, 0, 160, 90);
      return points.map(([x, y]) => {
        const at = (Math.floor(y * 90) * 160 + Math.floor(x * 160)) * 4;
        return [data[at]!, data[at + 1]!, data[at + 2]!];
      });
    };
    window.readNumber = () =>
      window.pixels(Array.from({ length: 8 }, (_, bit) => [(bit + 0.5) / 8, 0.5])).reduce((sum, [red], bit) => sum + (red > 128 ? 2 ** bit : 0), 0);
  });

export const settled = (page: Page) => expect(page.getByTestId('preview')).toHaveAttribute('data-settled', 'true');
export const number = async (page: Page) => page.evaluate(() => window.readNumber());
export const pixel = async (page: Page, x: number, y: number) => page.evaluate((point) => window.pixels([point])[0]!, [x, y] as [number, number]);

/** The largest and the average difference between the preview and the same frame saved in full size. */
async function compareWithSaved(page: Page) {
  await settled(page);
  const waiting = page.waitForEvent('download');
  await button(page, 'Save this picture').click();
  const png = (await readFile(await (await waiting).path())).toString('base64');
  return page.evaluate(async (data) => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0))], { type: 'image/png' }));
    const small = (source: CanvasImageSource) => {
      const canvas = new OffscreenCanvas(320, 180);
      const context = canvas.getContext('2d')!;
      context.imageSmoothingQuality = 'high';
      context.drawImage(source, 0, 0, 320, 180);
      const { data } = context.getImageData(0, 0, 320, 180);
      // Averages of small blocks. The preview of a phone is much smaller than the picture, so single pixels differ.
      const blocks = new Float32Array(64 * 36 * 4);
      for (let i = 0; i < data.length; i++) {
        const [x, y] = [Math.floor((i >> 2) % 320 / 5), Math.floor((i >> 2) / 320 / 5)];
        blocks[(y * 64 + x) * 4 + (i % 4)]! += data[i]! / 25;
      }
      return blocks;
    };
    const [a, b] = [small(document.querySelector<HTMLCanvasElement>('[data-testid=preview]')!), small(image)];
    let [sum, largest, bright] = [0, 0, 0];
    for (let i = 0; i < a.length; i++) {
      const difference = Math.abs(a[i]! - b[i]!);
      sum += difference;
      largest = Math.max(largest, difference);
      if (b[i]! > 40 && i % 4 !== 3) bright++;
    }
    return { size: [image.width, image.height], average: sum / a.length, largest, isBlack: bright < 20 };
  }, png);
}

export const expectSame = async (page: Page, wanted = [1920, 1080]) => {
  const { size, average, largest, isBlack } = await compareWithSaved(page);
  expect({ size, isBlack }).toEqual({ size: wanted, isBlack: false });
  expect(average).toBeLessThan(1.5);
  // Systems smooth small letters differently. Moving everything by 6 of 1920 pixels already gives 40 to 58.
  expect(largest).toBeLessThan(40);
};

/** Opens a section of the properties. */
export const openSection = async (page: Page, title: string) => {
  const toggle = page.getByRole('region', { name: title, exact: true }).getByRole('button', { name: title, exact: true });
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
};
export const slider = (page: Page, name: string) => page.getByRole('slider', { name, exact: true });
export const set = async (page: Page, name: string, key: string, times = 1) => {
  await slider(page, name).focus();
  for (let i = 0; i < times; i++) await page.keyboard.press(key);
};
export const seek = async (page: Page, key: string, times = 1) => {
  await page.getByTestId('clock').click();
  await page.locator('body').evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  for (let i = 0; i < times; i++) await page.keyboard.press(key);
};
