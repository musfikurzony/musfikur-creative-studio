import { readFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import { createProject, test } from './test';
import { button, clips, openVideoStudio } from './studio';

const LONG = 'আমাদের_একমাত্র_আশ্রয়দাতা_কে_a_very_long_name_that_does_not_fit_in_the_panel.mp4';
/** From top to bottom, without the empty ones. */
const lane = (page: Page, index: number) => page.getByTestId('lane').nth(index);
const video = async (name: string) => ({ name, mimeType: 'video/mp4', buffer: await readFile('tests/fixtures/clip.mp4') });

/** Drops files the way a browser does when they come from the computer. */
async function dropFromComputer(page: Page, selector: string, files: string[], at?: { x: number; y: number }) {
  const data = await Promise.all(files.map(async (name) => ({ name, base64: (await readFile(`tests/fixtures/${name}`)).toString('base64') })));
  const transfer = await page.evaluateHandle((list) => {
    const dataTransfer = new DataTransfer();
    for (const { name, base64 } of list) dataTransfer.items.add(new File([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], name));
    return dataTransfer;
  }, data);
  const box = (await page.locator(selector).first().boundingBox())!;
  const point = { clientX: box.x + (at?.x ?? box.width / 2), clientY: box.y + (at?.y ?? box.height / 2) };
  for (const type of ['dragenter', 'dragover', 'drop']) await page.dispatchEvent(selector, type, { dataTransfer: transfer, ...point });
}

async function openVideo(page: Page) {
  await createProject(page, 'Film');
  await page.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name: 'Video Studio' }).click();
}

test('a file with a long name can be added', async ({ page }) => {
  await openVideo(page);
  await page.getByTestId('media-picker').setInputFiles(await video(LONG));
  const add = button(page, `Add ${LONG} to timeline`);
  await add.scrollIntoViewIfNeeded();
  // The whole button must be inside the panel, which must not scroll sideways.
  const panel = page.locator('[data-tools]');
  const [inner, outer] = [(await add.boundingBox())!, (await panel.boundingBox())!];
  expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width);
  expect(await panel.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
  await add.click();
  await expect(clips(page)).toHaveCount(1);
});

test('an empty timeline shows a place for text, pictures and sound', async ({ page }) => {
  await openVideo(page);
  for (const kind of ['text', 'video', 'audio']) await expect(page.getByTestId(`empty-lane-${kind}`)).toBeVisible();
  await dropFromComputer(page, '[data-testid=empty-lane-video]', ['clip.mp4', 'picture.png']);
  await expect(clips(page)).toHaveCount(2);
  await expect(lane(page, 0).locator('[data-clip-id]')).toHaveCount(2);
  await dropFromComputer(page, '[data-testid=empty-lane-audio]', ['tone.mp3']);
  await expect(lane(page, 1).locator('[data-clip-id]')).toHaveCount(1);
  await expect(page.getByTestId('empty-lane-text')).toBeVisible();
  // One step for each file.
  await button(page, 'Undo').click();
  await expect(clips(page)).toHaveCount(2);
});

test('files dropped on the preview go to the end, those dropped on the list stay there', async ({ page }) => {
  await openVideo(page);
  await dropFromComputer(page, '[data-tools]', ['picture.png'], { x: 40, y: 20 });
  await expect(button(page, 'Add picture.png to timeline')).toBeVisible();
  await expect(clips(page)).toHaveCount(0);
  await dropFromComputer(page, '[data-testid=preview]', ['green.png']);
  await expect(clips(page)).toHaveCount(1);
});

test('dragging from the list puts a file on the track and at the time under the pointer', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Phones have no dragging between lists. They use the buttons.');
  await openVideoStudio(page, ['tests/fixtures/clip.mp4', 'tests/fixtures/picture.png'], ['clip.mp4']);
  await button(page, 'Add video track').click();
  await expect(page.getByTestId('lane')).toHaveCount(2);
  const row = page.getByRole('listitem').filter({ hasText: 'picture.png' });
  const target = lane(page, 0);
  await row.dragTo(target, { targetPosition: { x: 200, y: 20 } });
  const placed = target.locator('[data-clip-id]');
  await expect(placed).toHaveCount(1);
  const [clip, area] = [(await placed.boundingBox())!, (await target.boundingBox())!];
  expect(clip.x).toBeGreaterThan(area.x + 20);
  await expect(page.getByTestId('drop-line')).toHaveCount(0);
});

test('the media library puts a file on the timeline and shows it', async ({ page }) => {
  await createProject(page, 'Film');
  await page.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name: 'Media Library' }).click();
  await page.getByTestId('file-picker').setInputFiles(await video('Holiday.mp4'));
  await button(page, 'Add Holiday.mp4 to the timeline').click();
  await expect(page).toHaveURL(/\/video$/);
  await expect(clips(page)).toHaveCount(1);
});
