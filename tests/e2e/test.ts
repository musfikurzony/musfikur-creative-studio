import { expect, test as base, type Page } from '@playwright/test';

/** Every test fails if the page logs an error, so "no console errors" is checked everywhere. */
export const test = base.extend<{ consoleErrors: string[] }>({
  consoleErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
      page.on('pageerror', (error) => errors.push(error.message));
      await use(errors);
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

export async function createProject(page: Page, name: string, format = 'landscape') {
  await page.goto(`/projects/new?format=${format}`);
  await page.getByLabel('Name').fill(name);
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByLabel('Project name')).toHaveValue(name);
}

export const noSidewaysScroll = (page: Page) =>
  expect
    .poll(() => page.evaluate(() => document.querySelector('#main')!.scrollWidth - document.querySelector('#main')!.clientWidth))
    .toBeLessThanOrEqual(0);

export const fixture = (name: string) => `tests/fixtures/${name}`;
