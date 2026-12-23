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

/** Waits for the dialog to close, which happens once the deletion is stored. The page behind counts as hidden until then. */
export async function confirmDelete(page: Page, button: string) {
  const dialog = page.getByRole('alertdialog');
  await dialog.getByRole('button', { name: button }).click();
  await expect(dialog).toBeHidden();
}

export const noSidewaysScroll = (page: Page) =>
  expect
    .poll(() => page.evaluate(() => document.querySelector('#main')!.scrollWidth - document.querySelector('#main')!.clientWidth))
    .toBeLessThanOrEqual(0);

export const fixture = (name: string) => `tests/fixtures/${name}`;
