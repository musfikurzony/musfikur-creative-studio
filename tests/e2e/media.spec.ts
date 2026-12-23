import { expect, type Page } from '@playwright/test';
import { createProject, fixture, noSidewaysScroll, test } from './test';

const ALL = ['tone.mp3', 'tone.wav', 'tone.flac', 'clip.mp4', 'clip.webm', 'picture.png'];

const importFiles = (page: Page, names: string[]) => page.getByTestId('file-picker').setInputFiles(names.map(fixture));
const card = (page: Page, name: string) => page.getByRole('listitem').filter({ has: page.getByRole('button', { name, exact: true }) });
const status = (page: Page) => page.getByRole('region', { name: 'Import' }).getByRole('status');

async function menu(page: Page, name: string, action: string) {
  await page.getByRole('button', { name: `Actions for ${name}` }).click();
  await page.getByRole('menuitem', { name: action }).click();
}

test('real files import with correct details and survive a reload', async ({ page }) => {
  await page.goto('/workspaces/media');
  await importFiles(page, ALL);
  await expect(status(page)).toHaveText('6 added');
  await page.reload();

  await expect(card(page, 'tone.mp3')).toContainText('MP3, 0:02');
  await expect(card(page, 'tone.wav')).toContainText('WAV, 0:01, 44 KB');
  await expect(card(page, 'tone.flac')).toContainText('FLAC, 0:01');
  await expect(card(page, 'clip.mp4')).toContainText('MP4, 0:02');
  await expect(card(page, 'clip.webm')).toContainText('WebM, 0:02');
  await expect(card(page, 'picture.png')).toContainText('PNG, 400 × 300');
  for (const name of ['clip.webm', 'picture.png']) {
    await expect.poll(() => card(page, name).locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(100);
  }
  await noSidewaysScroll(page);

  await page.getByRole('button', { name: 'clip.webm', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('180 × 320');
  await expect(dialog).toContainText('25 fps');
  await expect(dialog).toContainText('VP9');
  await expect.poll(() => dialog.locator('video').evaluate((video: HTMLVideoElement) => video.videoWidth)).toBe(180);
});

test('stored audio plays', async ({ page }) => {
  await page.goto('/workspaces/media');
  await importFiles(page, ['tone.mp3']);
  await page.getByRole('button', { name: 'tone.mp3', exact: true }).click();
  const position = await page.getByRole('dialog').locator('audio').evaluate(async (audio: HTMLAudioElement) => {
    audio.muted = true;
    await audio.play();
    await new Promise((resolve) => setTimeout(resolve, 400));
    return audio.currentTime;
  });
  expect(position).toBeGreaterThan(0);
});

test('files are judged by content, not by name', async ({ page }) => {
  await page.goto('/workspaces/media');
  await page.getByTestId('file-picker').setInputFiles([
    { name: 'fake.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('this is only text, not music') },
    { name: 'empty.wav', mimeType: 'audio/wav', buffer: Buffer.alloc(0) },
    { name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]) },
    { name: 'broken.mp4', mimeType: 'video/mp4', buffer: Buffer.from('\0\0\0\x18ftypisom\0\0\0\0isommp42 and then nothing useful') },
  ]);
  await expect(status(page)).toHaveText('0 added, 4 not imported');
  const report = page.getByRole('region', { name: 'Import' });
  await expect(report).toContainText('isn’t an audio, video or image format');
  await expect(report).toContainText('This file is empty.');
  await page.reload();
  await expect(page.getByText('No media yet')).toBeVisible();
});

test('the same file is not stored twice', async ({ page }) => {
  await page.goto('/workspaces/media');
  await importFiles(page, ['tone.wav']);
  await expect(status(page)).toHaveText('1 added');
  await importFiles(page, ['tone.wav']);
  await expect(status(page)).toHaveText('0 added, 1 already in your library');
  await expect(page.getByRole('button', { name: 'Actions for tone.wav' })).toHaveCount(1);
});

test('files can be dropped on the page', async ({ page }) => {
  await page.goto('/workspaces/media');
  await expect(page.getByText('No media yet')).toBeVisible();
  const transfer = await page.evaluateHandle(async () => {
    const canvas = new OffscreenCanvas(20, 10);
    canvas.getContext('2d')!.fillRect(0, 0, 5, 5);
    const data = new DataTransfer();
    data.items.add(new File([await canvas.convertToBlob()], 'dropped.png'));
    return data;
  });
  const target = page.getByText('No media yet');
  await target.dispatchEvent('dragenter', { dataTransfer: transfer });
  await expect(page.getByText('Drop files to import')).toBeVisible();
  await target.dispatchEvent('drop', { dataTransfer: transfer });
  await expect(page.getByText('Drop files to import')).toBeHidden();
  await expect(card(page, 'dropped.png')).toContainText('20 × 10');
});

test('search, filter, rename and delete', async ({ page }) => {
  await page.goto('/workspaces/media');
  await importFiles(page, ['tone.mp3', 'picture.png']);
  await expect(status(page)).toHaveText('2 added');
  await page.getByLabel('Type').selectOption('Images');
  await expect(page.getByRole('button', { name: 'tone.mp3', exact: true })).toBeHidden();
  await page.getByLabel('Search media').fill('tone');
  await page.getByRole('button', { name: 'Clear filters' }).click();

  await page.getByRole('button', { name: 'tone.mp3', exact: true }).click();
  await page.getByLabel('Name in the library').fill('Intro music');
  await page.getByRole('button', { name: 'Save name' }).click();
  await expect(card(page, 'Intro music')).toBeVisible();

  await menu(page, 'Intro music', 'Delete');
  await page.getByRole('button', { name: 'Delete file' }).click();
  await expect(card(page, 'Intro music')).toBeHidden();
  await page.reload();
  await expect(card(page, 'picture.png')).toBeVisible();
  await expect(page.getByText('1 file,')).toBeVisible();
});

test('projects keep their own media, and missing files are shown', async ({ page }) => {
  await page.goto('/workspaces/media');
  await importFiles(page, ['picture.png']);
  await expect(status(page)).toHaveText('1 added');

  await createProject(page, 'Trailer');
  await page.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name: 'Media Library' }).click();
  await expect(page.getByText('No media in this project yet')).toBeVisible();
  await importFiles(page, ['tone.mp3']);
  await expect(page.getByRole('button', { name: 'This project (1)' })).toBeVisible();
  await page.getByRole('button', { name: 'All media (2)' }).click();
  await menu(page, 'picture.png', 'Add to project');
  await page.getByRole('button', { name: 'This project (2)' }).click();
  await expect(card(page, 'picture.png')).toBeVisible();

  await menu(page, 'tone.mp3', 'Delete');
  await expect(page.getByRole('alertdialog')).toContainText('A project uses this file');
  await page.getByRole('button', { name: 'Delete file' }).click();
  await expect(page.getByText('Missing from this device')).toBeVisible();
  await menu(page, 'tone.mp3', 'Remove from project');
  await expect(page.getByRole('button', { name: 'This project (1)' })).toBeVisible();
});

test('a backup restores a project and its media on another device', async ({ page, browser, baseURL }) => {
  await createProject(page, 'Holiday', 'square');
  await page.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name: 'Media Library' }).click();
  await importFiles(page, ['clip.webm', 'tone.mp3']);
  await expect(status(page)).toHaveText('2 added');
  await page.goto('/projects');
  const downloading = page.waitForEvent('download');
  await menu(page, 'Holiday', 'Save backup');
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('Holiday.mcsproj');
  const path = await download.path();

  // A new browser context has empty storage, like a different computer.
  const other = await browser.newContext({ baseURL: baseURL! });
  const page2 = await other.newPage();
  await page2.goto('/projects');
  await page2.getByTestId('backup-picker').setInputFiles(path);
  await expect(page2.getByLabel('Project name')).toHaveValue('Holiday');
  await page2.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name: 'Media Library' }).click();
  await expect(page2.getByRole('button', { name: 'This project (2)' })).toBeVisible();
  await page2.getByRole('button', { name: 'clip.webm', exact: true }).click();
  await expect.poll(() => page2.locator('video').evaluate((video: HTMLVideoElement) => video.videoWidth)).toBe(180);

  // Opening it again makes a second project and reuses the media.
  await page2.goto('/projects');
  await page2.getByTestId('backup-picker').setInputFiles(path);
  await expect(page2.getByLabel('Project name')).toHaveValue('Holiday 2');
  await page2.goto('/workspaces/media');
  await expect(page2.getByText('2 files,')).toBeVisible();

  await page2.goto('/projects');
  await page2.getByTestId('backup-picker').setInputFiles(fixture('tone.mp3'));
  await expect(page2.getByText('This isn’t a Musfikur Creative Studio backup.').first()).toBeVisible();
  await other.close();
});
