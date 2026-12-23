import { readFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import { button, clips, expectSame, openSection, openVideoStudio, pixel, seek, set, slider, watchPreview } from './studio';
import { fixture, test } from './test';

// corners.png is twice as wide as high. Its quarters are red (top left), green (top right), blue (bottom left) and black.
const near = async (page: Page, x: number, y: number, color: [number, number, number], tolerance = 25) =>
  expect
    .poll(async () => {
      const seen = await pixel(page, x, y);
      return seen.every((value, channel) => Math.abs(value - color[channel]!) <= tolerance) ? color : seen;
    })
    .toEqual(color);

test.beforeEach(({ page }) => watchPreview(page));

test('colors, color files, blur and green screen change the picture', async ({ page }) => {
  await openVideoStudio(page, fixture('corners.png'), ['corners.png']);
  await near(page, 0.25, 0.3, [255, 0, 0]);
  await openSection(page, 'Color');
  await page.getByLabel('Filter', { exact: true }).selectOption('Black and white');
  await expect.poll(async () => { const seen = await pixel(page, 0.75, 0.3); return Math.max(...seen) - Math.min(...seen); }).toBeLessThan(4);
  await expectSame(page);
  await page.getByLabel('Filter', { exact: true }).selectOption('');
  await near(page, 0.25, 0.3, [255, 0, 0]);

  // A color table that turns every color into its opposite.
  const rows = Array.from({ length: 8 }, (_, i) => [i & 1, (i >> 1) & 1, i >> 2].map((v) => 1 - v).join(' ')).join('\n');
  await page.getByTestId('lut-picker').setInputFiles({ name: 'Negative.cube', mimeType: 'text/plain', buffer: Buffer.from(`LUT_3D_SIZE 2\n${rows}\n`) });
  await near(page, 0.25, 0.3, [0, 255, 255]);
  await near(page, 0.75, 0.7, [255, 255, 255]);
  await expect(page.getByLabel('Color file (LUT)')).toContainText('Negative');
  await set(page, 'Strength', 'Home');
  await near(page, 0.25, 0.3, [255, 0, 0]);
  await button(page, 'Undo').click();
  // Shown once it is saved.
  await near(page, 0.25, 0.3, [0, 255, 255]);
  await page.reload();
  await near(page, 0.25, 0.3, [0, 255, 255]);
  await clips(page).locator('[data-clip-button]').click();
  await page.getByLabel('Color file (LUT)').selectOption('');

  await openSection(page, 'Blur and sharpen');
  await set(page, 'Blur', 'End');
  // The border between red and green runs together.
  await expect.poll(async () => { const [r, g] = await pixel(page, 0.5, 0.3); return r > 80 && r < 180 && g > 60 && g < 180; }).toBe(true);
  await expectSame(page);
  await set(page, 'Blur', 'Home');

  await openSection(page, 'Green screen');
  await page.getByLabel('Make one color transparent').click();
  await near(page, 0.75, 0.3, [0, 0, 0]);
  await near(page, 0.25, 0.3, [255, 0, 0]);
  await near(page, 0.25, 0.7, [0, 0, 255]);
  await expectSame(page);

  // Not a color file.
  await page.getByTestId('lut-picker').setInputFiles({ name: 'wrong.cube', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await expect(page.getByText('The color file wasn’t loaded').first()).toBeVisible();
});

test('text has its own track, can be changed, and is saved', async ({ page }) => {
  await openVideoStudio(page, fixture('corners.png'), ['corners.png']);
  await button(page, 'Title').click();
  await expect(clips(page)).toHaveCount(2);
  await expect(page.getByRole('textbox', { name: 'Words' })).toHaveValue('Title');
  await seek(page, 'ArrowRight', 2);
  await expectSame(page);

  // A black box makes the size of the text easy to see.
  await page.getByRole('textbox', { name: 'Words' }).fill('M\nM\nM');
  await set(page, 'Box behind', 'End');
  await near(page, 0.5, 0.3, [0, 0, 0], 90);
  await expect(clips(page).filter({ hasText: 'M' })).toHaveCount(1);
  await expectSame(page);
  await page.getByLabel('Typeface').selectOption('Playfair Display');
  await button(page, 'Italic').click();
  await expectSame(page);
  await page.reload();
  await clips(page).filter({ hasText: 'M' }).locator('[data-grip=move]').click();
  await expect(page.getByRole('textbox', { name: 'Words' })).toHaveValue('M\nM\nM');
  await expect(page.getByLabel('Typeface')).toHaveValue('playfair');
  await expect(button(page, 'Italic')).toHaveAttribute('aria-pressed', 'true');
  // Sound tools make no sense for text.
  await expect(page.getByRole('slider', { name: 'Clip volume' })).toHaveCount(0);

  await button(page, 'Undo').isDisabled();
  await button(page, 'Watermark').click();
  await expect(clips(page)).toHaveCount(3);
});

test('a transition replaces one picture with the next', async ({ page }) => {
  await openVideoStudio(page, [fixture('green.png'), fixture('corners.png')], ['green.png', 'corners.png']);
  await button(page, 'Fill canvas').click();
  await openSection(page, 'Transitions');
  await page.getByLabel('From the clip before').selectOption('Wipe right');
  await expect(page.getByText('as long as the clips overlap')).toBeVisible();
  // The overlap is the last second of the first clip, from 4 to 5 seconds. Stop in its middle.
  await seek(page, 'Home');
  await seek(page, 'ArrowRight', 4);
  for (let i = 0; i < 15; i++) await page.keyboard.press('.');
  await near(page, 0.2, 0.25, [255, 0, 0]);
  const [red, green] = await pixel(page, 0.7, 0.8);
  expect(red).toBeLessThan(100);
  expect(green).toBeGreaterThan(80);
  await expectSame(page);
  await seek(page, 'ArrowRight');
  await near(page, 0.7, 0.8, [0, 0, 0]);
});

test('a picture moves between keyframes', async ({ page }) => {
  await openVideoStudio(page, fixture('corners.png'), ['corners.png']);
  await seek(page, 'Home');
  await button(page, 'Keyframe for left and right').click();
  await expect(page.getByTestId('keyframe')).toHaveCount(1);
  await seek(page, 'ArrowRight', 2);
  await set(page, 'Left and right', 'End');
  await expect(page.getByTestId('keyframe')).toHaveCount(2);
  // All the way to the right it is out of view, half way its left half is seen.
  await near(page, 0.75, 0.3, [0, 0, 0]);
  await seek(page, 'ArrowLeft');
  await near(page, 0.75, 0.3, [255, 0, 0]);
  await near(page, 0.25, 0.3, [0, 0, 0]);
  await expect(slider(page, 'Left and right')).toHaveAttribute('aria-valuetext', '50%');
  await expectSame(page);

  await button(page, 'Previous keyframe').click();
  await near(page, 0.25, 0.3, [255, 0, 0]);
  await page.getByLabel('Movement after this keyframe').selectOption('Jump');
  await seek(page, 'ArrowRight');
  await near(page, 0.25, 0.3, [255, 0, 0]);
  await button(page, 'Reset').first().click();
  await expect(page.getByTestId('keyframe')).toHaveCount(0);
});

test('subtitles come from a file and go back to one', async ({ page }) => {
  await openVideoStudio(page, fixture('corners.png'), ['corners.png']);
  const srt = '1\n00:00:00,500 --> 00:00:01,500\nHello there\n\n2\n00:00:02,000 --> 00:00:04,000\nTwo\nlines\n';
  await page.getByTestId('subtitle-picker').setInputFiles({ name: 'words.srt', mimeType: 'application/x-subrip', buffer: Buffer.from(srt) });
  await expect(clips(page)).toHaveCount(3);
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save “Subtitles” as .srt' }).click();
  expect(await readFile(await (await waiting).path(), 'utf8')).toBe(srt);
  await seek(page, 'Home');
  await seek(page, 'ArrowRight', 3);
  await expectSame(page);
  await page.getByTestId('subtitle-picker').setInputFiles({ name: 'words.srt', mimeType: 'application/x-subrip', buffer: Buffer.from('nothing') });
  await expect(page.getByText('The subtitles weren’t added').first()).toBeVisible();
});
