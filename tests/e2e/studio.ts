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
