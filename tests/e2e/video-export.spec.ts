import { readFile } from 'node:fs/promises';
import { expect, type Download, type Page } from '@playwright/test';
import { sine, wavFile } from './sound';
import { button, clips, openAudioStudio, openVideoStudio, seek, settled, watchPreview } from './studio';
import { fixture, noSidewaysScroll, test } from './test';
import { exportNow, previewPixels, unlike, watch } from './watch';

const studio = (page: Page, name: string | RegExp) => page.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name }).click();
const openExport = async (page: Page) => {
  await studio(page, 'Export Center');
  await expect(page.getByRole('form', { name: 'Video export' })).toBeVisible();
};
const files = (page: Page) => page.getByRole('region', { name: 'Exported files' }).getByRole('listitem');
/** When a tone is heard in the file, in seconds. */
const soundOf = async (page: Page, download: Download) =>
  page.evaluate(
    async (data) => {
      const sound = await new OfflineAudioContext(1, 1, 48_000).decodeAudioData(Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0)).buffer);
      const samples = sound.getChannelData(0);
      const loud = (value: number) => Math.abs(value) > 0.1;
      return { first: samples.findIndex(loud) / 48_000, last: samples.findLastIndex(loud) / 48_000, seconds: sound.duration };
    },
    (await readFile(await download.path())).toString('base64'),
  );

/** Files and generated sounds cannot be mixed otherwise. */
const loaded = async (name: string, mimeType: string) => ({ name, mimeType, buffer: await readFile(fixture(name)) });
const choose = (page: Page, kind: string) => page.getByRole('group', { name: 'Kind of file' }).locator('label').filter({ hasText: kind }).click();

/** The middle of a frame at 30 frames per second. */
const middle = (frame: number) => (frame + 0.5) / 30;

test.beforeEach(({ page }) => watchPreview(page));

test('every frame is in an exported MP4, in order', async ({ page }) => {
  // The export takes about a second, but the player needs a moment for each of the 120 jumps.
  test.slow();
  await openVideoStudio(page, fixture('numbered.mp4'), ['numbered.mp4']);
  await openExport(page);
  await page.getByLabel('Size').selectOption('854x480');
  const download = await exportNow(page);
  expect(download.suggestedFilename()).toBe('Film.mp4');
  const film = await watch(page, download, Array.from({ length: 120 }, (_, frame) => middle(frame)));
  expect(film.size).toEqual([854, 480]);
  expect(Math.abs(film.seconds - 4)).toBeLessThan(0.05);
  expect(film.frames.map(({ number }) => number)).toEqual(Array.from({ length: 120 }, (_, frame) => frame));
  await expect(files(page).first()).toContainText('854 × 480, H.264');
  await expect(page.getByLabel('Film.mp4', { exact: true })).toBeVisible();
});

test('a part of a reversed video in WebM', async ({ page }) => {
  await openVideoStudio(page, fixture('numbered.mp4'), ['numbered.mp4']);
  await button(page, 'Reverse').click();
  await expect(page.getByText('Saved on this device').first()).toBeAttached();
  await openExport(page);
  await page.getByRole('radio', { name: 'WebM' }).check();
  await page.getByLabel('Size').selectOption('854x480');
  await page.getByLabel('How much').selectOption('part');
  await page.getByLabel('From (seconds)').fill('1');
  await page.getByLabel('To (seconds)').fill('2');
  const { frames, seconds } = await watch(page, await exportNow(page), Array.from({ length: 30 }, (_, frame) => middle(frame)));
  expect(Math.abs(seconds - 1)).toBeLessThan(0.05);
  expect(frames.map(({ number }) => number)).toEqual(Array.from({ length: 30 }, (_, frame) => 89 - frame));
});

test('picture and sound are together in the file', async ({ page }) => {
  // Two seconds of silence, then one of sound. The image begins together with the sound.
  const beep = wavFile('beep.wav', 3, 48_000, (time) => (time >= 2 ? sine(1000)(time) : 0));
  await openVideoStudio(page, [beep, await loaded('corners.png', 'image/png')], ['beep.wav']);
  await seek(page, 'Home');
  await seek(page, 'ArrowRight', 2);
  await button(page, 'Add corners.png at the playhead').click();
  await expect(clips(page)).toHaveCount(2);
  await openExport(page);
  await page.getByLabel('Size').selectOption('854x480');
  const download = await exportNow(page);
  const sound = await soundOf(page, download);
  // Compressed sound can begin a few hundredths of a second early or late.
  expect(Math.abs(sound.first - 2)).toBeLessThan(0.04);
  expect(Math.abs(sound.last - 3)).toBeLessThan(0.06);
  const { frames } = await watch(page, download, [middle(59), middle(60)]);
  const light = frames.map(({ pixels }) => pixels.reduce((a, b, i) => a + (i % 4 === 3 ? 0 : b), 0) / pixels.length);
  expect(light[0]).toBeLessThan(3);
  expect(light[1]).toBeGreaterThan(30);
});

test('text, transitions, color and a visualizer look like the preview', async ({ page }) => {
  test.slow();
  const song = wavFile('song.wav', 4, 48_000, (time) => 0.4 * Math.sin(2 * Math.PI * 90 * time) + 0.2 * Math.sin(2 * Math.PI * 1500 * time));
  await openVideoStudio(page, [await loaded('corners.png', 'image/png'), song], ['corners.png']);
  await seek(page, 'Home');
  await button(page, 'Title').click();
  await expect(clips(page)).toHaveCount(2);
  await button(page, 'Add song.wav at the playhead').click();
  await expect(clips(page)).toHaveCount(3);
  await studio(page, /Visualizer/);
  await page.getByRole('region', { name: 'Designs' }).getByRole('button', { name: 'Neon bars', exact: true }).click();
  await expect(clips(page)).toHaveCount(4);
  await seek(page, 'Home');
  await seek(page, 'ArrowRight', 2);
  await settled(page);
  const seen = await previewPixels(page);
  await openExport(page);
  await page.getByLabel('How much').selectOption('part');
  await page.getByLabel('From (seconds)').fill('1.9');
  await page.getByLabel('To (seconds)').fill('2.2');
  const { frames, size } = await watch(page, await exportNow(page), [middle(3)]);
  expect(size).toEqual([1920, 1080]);
  expect(seen.filter((value) => value > 100).length).toBeGreaterThan(2000);
  expect(unlike(frames[0]!.pixels, seen)).toBeLessThan(5);
});

test('files wait in a queue, can be cancelled, and go back into the project', async ({ page }) => {
  await openVideoStudio(page, fixture('numbered.mp4'), ['numbered.mp4']);
  await openExport(page);
  await page.getByLabel('Size').selectOption('1280x720');
  await button(page, 'Export MP4').click();
  await page.getByRole('radio', { name: 'WebM' }).check();
  await button(page, 'Add to queue').click();
  await choose(page, 'Audio');
  await button(page, 'Add to queue').click();
  await expect(files(page)).toHaveCount(3);
  await button(page, 'Cancel Film.webm').click();
  await expect(files(page).nth(1)).toContainText('Cancelled');
  await expect(files(page).nth(2)).toContainText('Done');
  await expect(files(page).nth(0)).toContainText('Done');
  await files(page).nth(0).getByRole('button', { name: 'Add to project media' }).click();
  await expect(files(page).nth(0).getByRole('button', { name: 'In project media' })).toBeVisible();
  await noSidewaysScroll(page);
  await page.reload();
  // The last video settings are kept.
  await expect(page.getByLabel('Size')).toHaveValue('1280x720');
  await studio(page, 'Video Studio');
  await expect(page.getByRole('button', { name: 'Add Film.mp4 to timeline' })).toBeVisible();
});

test('a project with sound only explains what is missing', async ({ page }) => {
  await openAudioStudio(page, fixture('tone.wav'), ['tone.wav']);
  await studio(page, 'Export Center');
  await expect(page.getByRole('form', { name: 'Audio export' })).toBeVisible();
  await choose(page, 'Video');
  await expect(page.getByText('There is no picture on the timeline.', { exact: false })).toBeVisible();
});

test('a cancelled video leaves nothing behind, and the next one works', async ({ page }) => {
  await openVideoStudio(page, fixture('numbered.mp4'), ['numbered.mp4']);
  await openExport(page);
  await page.getByLabel('Size').selectOption('3840x2160');
  await button(page, 'Export MP4').click();
  await expect(files(page).first()).toContainText('Exporting');
  await button(page, 'Cancel export').click();
  await expect(files(page).first()).toContainText('Cancelled');
  await expect(files(page).getByRole('button', { name: 'Save file' })).toHaveCount(0);
  await page.getByLabel('Size').selectOption('854x480');
  expect((await exportNow(page)).suggestedFilename()).toBe('Film.mp4');
});

test('a missing file is named instead of making a broken video', async ({ page }) => {
  await openVideoStudio(page, fixture('numbered.mp4'), ['numbered.mp4']);
  await page.evaluate(async () => {
    const [{ name }] = (await indexedDB.databases()) as [{ name: string }];
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open(name);
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error!);
    });
    const stores = [...db.objectStoreNames].filter((store) => /blob|file/i.test(store));
    if (stores.length === 0) throw new Error(`No files among ${[...db.objectStoreNames].join()}`);
    const change = db.transaction(stores, 'readwrite');
    for (const store of stores) change.objectStore(store).clear();
    await new Promise((resolve) => (change.oncomplete = resolve));
    db.close();
  });
  await openExport(page);
  await button(page, 'Export MP4').click();
  await expect(files(page).first()).toContainText('“numbered.mp4” is missing from this device.');
});
