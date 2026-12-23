import { expect, test as base, type Page } from '@playwright/test';

// Every test fails if the page logs an error, so "no console errors" is checked everywhere.
const test = base.extend<{ consoleErrors: string[] }>({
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

const WORKSPACES = [
  ['Audio Studio', 'audio'],
  ['Video Studio', 'video'],
  ['Music Visualizer Studio', 'visualizer'],
  ['AI Studio', 'ai'],
  ['Media Library', 'media'],
  ['Export Center', 'export'],
] as const;

async function createProject(page: Page, name: string, format = 'landscape') {
  await page.goto(`/projects/new?format=${format}`);
  await page.getByLabel('Name').fill(name);
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByLabel('Project name')).toHaveValue(name);
}

const noSidewaysScroll = (page: Page) =>
  expect
    .poll(() => page.evaluate(() => document.querySelector('#main')!.scrollWidth - document.querySelector('#main')!.clientWidth))
    .toBeLessThanOrEqual(0);

test('dashboard loads and all six workspaces open', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Create. Edit. Visualize.' })).toBeVisible();
  await noSidewaysScroll(page);
  const nav = page.getByRole('navigation', { name: 'Workspaces' });
  for (const [name, id] of WORKSPACES) {
    await nav.getByRole('link', { name }).click();
    await expect(page).toHaveURL(`/workspaces/${id}`);
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await noSidewaysScroll(page);
  }
});

test('a project is created, renamed and still there after a reload', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: /Vertical/ }).click();
  await expect(page.getByLabel('Name')).toHaveValue('Untitled project');
  await page.getByLabel('Name').fill('Summer reel');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page).toHaveURL(/\/projects\/[\w-]+\/video$/);
  await expect(page.getByTestId('canvas-frame')).toContainText('1080 × 1920');

  const title = page.getByLabel('Project name');
  await title.fill('Winter reel');
  await title.press('Enter');
  await expect(page.getByText('Saved on this device')).toBeAttached();
  await page.reload();
  await expect(title).toHaveValue('Winter reel');

  // Escape puts the old name back.
  await title.fill('Oops');
  await title.press('Escape');
  await expect(title).toHaveValue('Winter reel');

  await page.getByRole('link', { name: 'All projects' }).click();
  await expect(page.getByRole('heading', { name: 'Winter reel' })).toBeVisible();
});

test('project settings are saved and invalid sizes are refused', async ({ page }) => {
  await createProject(page, 'Settings');
  await page.getByLabel('Audio sample rate').selectOption({ label: '44.1 kHz' });
  await page.getByLabel('Canvas').selectOption('Custom size');
  await page.getByLabel('Width (px)').fill('1279');
  await page.getByLabel('Width (px)').press('Enter');
  await expect(page.getByRole('alert')).toContainText('even number');
  await page.getByLabel('Width (px)').fill('1280');
  await page.getByLabel('Width (px)').press('Enter');
  await expect(page.getByTestId('canvas-frame')).toContainText('1280 × 1080');
  await page.reload();
  await expect(page.getByLabel('Width (px)')).toHaveValue('1280');
  await expect(page.getByLabel('Audio sample rate')).toHaveValue('44100');
});

test('library can search, rename, duplicate and delete', async ({ page }) => {
  await createProject(page, 'Alpha');
  await createProject(page, 'Beta', 'square');
  await page.goto('/projects');
  await expect(page.getByRole('listitem')).toHaveCount(2);

  await page.getByRole('button', { name: 'Actions for Alpha' }).click();
  await page.getByRole('menuitem', { name: 'Rename' }).click();
  await page.getByRole('dialog').getByLabel('Name').fill('Gamma');
  await page.getByRole('dialog').getByRole('button', { name: 'Rename' }).click();
  await expect(page.getByRole('heading', { name: 'Gamma' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Actions for Gamma' })).toBeFocused();

  await page.getByRole('button', { name: 'Actions for Beta' }).click();
  await page.getByRole('menuitem', { name: 'Duplicate' }).click();
  await expect(page.getByRole('heading', { name: 'Beta 2' })).toBeVisible();

  await page.getByRole('button', { name: 'Actions for Gamma' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete project' }).click();
  await expect(page.getByRole('heading', { name: 'Gamma' })).toBeHidden();

  await page.getByLabel('Search projects').fill('zzz');
  await expect(page.getByText('No projects match “zzz”')).toBeVisible();
  await page.getByRole('button', { name: 'Clear search' }).click();
  await page.reload();
  await expect(page.getByRole('heading', { level: 2 })).toHaveCount(2);
});

test('reopening a project returns to the workspace last used', async ({ page }) => {
  await createProject(page, 'Song');
  await page.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name: 'Audio Studio' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Audio Studio' })).toBeVisible();
  await page.goto('/projects');
  await page.getByRole('link', { name: 'Song' }).click();
  await expect(page).toHaveURL(/\/audio$/);
});

test('a form without a name explains the problem', async ({ page }) => {
  await page.goto('/projects/new');
  await page.getByLabel('Name').fill('  ');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByText('Give the project a name.')).toBeVisible();
});

test('unknown pages and projects are explained', async ({ page }) => {
  await page.goto('/nowhere');
  await expect(page.getByText('Page not found')).toBeVisible();
  await page.goto('/workspaces/nope');
  await expect(page.getByText('Page not found')).toBeVisible();
  await page.goto('/projects/missing/video');
  await expect(page.getByText('Project not found')).toBeVisible();
});

test('blocked storage shows an error instead of crashing', async ({ page }) => {
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => {
      throw new DOMException('denied', 'SecurityError');
    };
  });
  await page.goto('/projects');
  await expect(page.getByText('Your projects can’t be loaded')).toBeVisible();
  await page.goto('/projects/new');
  await page.getByLabel('Name').fill('Keep me');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('alert')).toContainText('The project wasn’t created.');
  await expect(page.getByLabel('Name')).toHaveValue('Keep me');
});

test('panels collapse, expand and remember their size', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Small screens use a stacked layout without resizable panels.');
  await page.goto('/workspaces/video');
  const toggle = page.getByRole('button', { name: 'Tools panel' });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('heading', { name: 'Tools' })).not.toBeInViewport();
  await toggle.click();
  await expect(page.getByRole('heading', { name: 'Tools' })).toBeInViewport();

  const panel = page.locator('#tools');
  const before = (await panel.boundingBox())!;
  const x = before.x + before.width;
  await page.mouse.move(x, 300);
  await page.mouse.down();
  await page.mouse.move(x + 80, 300, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => Math.round((await panel.boundingBox())!.width - before.width)).toBeGreaterThan(70);
  const resized = (await panel.boundingBox())!.width;
  await page.reload();
  await expect.poll(async () => Math.abs((await panel.boundingBox())!.width - resized)).toBeLessThan(3);
});
