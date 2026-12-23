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
