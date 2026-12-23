import { readFile } from 'node:fs/promises';
import { expect } from '@playwright/test';
import { createProject, test } from './test';

const visible = (text: string | RegExp) => ({ hasText: text, visible: true });

test('every page shows the version and who made the app', async ({ page }) => {
  const { version } = JSON.parse(await readFile('package.json', 'utf8')) as { version: string };
  const footer = page.locator('footer').filter(visible('© 2026 Musfikur Rahman'));
  for (const path of ['/', '/projects', '/workspaces/export', '/workspaces/ai']) {
    await page.goto(path);
    await expect(footer).toContainText(`Version ${version}`);
  }
  await createProject(page, 'Film');
  await expect(footer).toContainText(`Version ${version}`);
  await expect(footer.getByRole('button')).toHaveCount(0);
});

test('an open page tells when a newer version is online', async ({ page }) => {
  await page.route('**/version.json', (route) => route.fulfill({ json: { version: '99.0.0' } }));
  await page.goto('/');
  const reload = page.getByRole('button', { name: 'Reload to use version 99.0.0' }).filter({ visible: true });
  await expect(reload).toBeVisible();
  await page.unroute('**/version.json');
  await reload.click();
  await expect(page.locator('footer').filter({ visible: true })).toBeVisible();
  await expect(reload).toHaveCount(0);
});
