import { expect, type Page } from '@playwright/test';
import { button, clips, number, openVideoStudio, pixel, seconds, settled, watchPreview } from './studio';
import { fixture, test } from './test';

// corners.png is twice as wide as high. Its quarters are red (top left), green (top right), blue (bottom left) and black.
const colorAt = async (page: Page, x: number, y: number) => {
  const [red, green, blue] = await pixel(page, x, y);
  return red > 128 ? 'red' : green > 128 ? 'green' : blue > 128 ? 'blue' : 'black';
};
const shows = (page: Page, points: [number, number, string][]) =>
  expect.poll(() => Promise.all(points.map(([x, y]) => colorAt(page, x, y)))).toEqual(points.map(([, , color]) => color));
const slider = (page: Page, name: string) => page.getByRole('region', { name: 'Picture' }).getByRole('slider', { name, exact: true });
const press = async (page: Page, name: string, key: string, times: number) => {
  await slider(page, name).focus();
  for (let i = 0; i < times; i++) await page.keyboard.press(key);
};

test.beforeEach(({ page }) => watchPreview(page));

async function openCorners(page: Page) {
  await openVideoStudio(page, fixture('corners.png'), ['corners.png']);
  // 1920 × 960 on a canvas of 1920 × 1080.
  await shows(page, [[0.25, 0.3, 'red'], [0.75, 0.3, 'green'], [0.25, 0.7, 'blue'], [0.25, 0.02, 'black']]);
}

test('fit, fill, turn, mirror and crop show in the preview', async ({ page }) => {
  await openCorners(page);
  await button(page, 'Fill canvas').click();
  await shows(page, [[0.25, 0.02, 'red'], [0.75, 0.02, 'green']]);
  await button(page, 'Fit inside').click();
  await button(page, 'Mirror').click();
  await shows(page, [[0.25, 0.3, 'green'], [0.75, 0.3, 'red'], [0.75, 0.7, 'blue']]);
  await button(page, 'Mirror').click();
  await button(page, 'Turn upside down').click();
  await shows(page, [[0.25, 0.3, 'blue'], [0.25, 0.7, 'red'], [0.75, 0.7, 'green']]);
  await button(page, 'Turn upside down').click();

  // Clockwise and as high as the canvas: blue comes to the top left, red to the top right.
  await button(page, 'Rotate 90°').click();
  await shows(page, [[0.43, 0.25, 'blue'], [0.57, 0.25, 'red'], [0.57, 0.75, 'green'], [0.25, 0.3, 'black']]);
  await button(page, 'Reset').click();
  await shows(page, [[0.25, 0.3, 'red'], [0.75, 0.3, 'green']]);

  // Without its right half, only red over blue is left, a square in the middle.
  await press(page, 'Crop right', 'PageUp', 5);
  await expect(slider(page, 'Crop right')).toHaveAttribute('aria-valuetext', '50%');
  await shows(page, [[0.5, 0.25, 'red'], [0.7, 0.25, 'red'], [0.5, 0.75, 'blue'], [0.1, 0.25, 'black']]);
  await press(page, 'Crop left', 'End', 1);
  // The opposite sides never meet.
  await expect.poll(async () => Number.parseInt((await slider(page, 'Crop left').getAttribute('aria-valuetext')) ?? '')).toBe(45);
  await button(page, 'Reset').click();
  await expect(button(page, 'Reset')).toHaveCount(0);

  // Every step can be undone, and all of it is still there after a reload.
  await button(page, 'Undo').click();
  await expect(button(page, 'Reset')).toBeVisible();
  await button(page, 'Redo').click();
  await button(page, 'Mirror').click();
  await shows(page, [[0.25, 0.3, 'green']]);
  await page.reload();
  await shows(page, [[0.25, 0.3, 'green'], [0.75, 0.3, 'red']]);
});

test('a picture is moved, resized and turned in the preview', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Uses a mouse');
  await openCorners(page);
  const preview = (await page.getByTestId('preview').boundingBox())!;
  const at = (x: number, y: number) => [preview.x + preview.width * x, preview.y + preview.height * y] as const;
  const drag = async (from: readonly [number, number], to: readonly [number, number]) => {
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2);
    await page.mouse.move(...to, { steps: 3 });
    await page.mouse.up();
  };
  // The bottom right corner goes halfway to the middle.
  await drag(at(1, 0.5 + 960 / 1080 / 2), at(0.75, 0.5 + 960 / 1080 / 4));
  await expect(slider(page, 'Size')).toHaveAttribute('aria-valuetext', '50%');
  await shows(page, [[0.35, 0.4, 'red'], [0.65, 0.4, 'green'], [0.1, 0.4, 'black']]);
  await drag(at(0.4, 0.4), at(0.15, 0.4));
  await expect(slider(page, 'Left and right')).toHaveAttribute('aria-valuetext', '-25%');
  await expect(slider(page, 'Up and down')).toHaveAttribute('aria-valuetext', '0%');
  await shows(page, [[0.1, 0.4, 'red'], [0.4, 0.4, 'green'], [0.65, 0.4, 'black']]);
  // The round handle sits at the bottom. To the left of the middle is a quarter turn, and it snaps there.
  const handle = (await page.getByTestId('rotate-handle').boundingBox())!;
  const middle = at(0.25, 0.5);
  await drag([handle.x + handle.width / 2, handle.y + handle.height / 2], [middle[0] - 80, middle[1] + 2]);
  await expect(slider(page, 'Rotation')).toHaveAttribute('aria-valuetext', '90°');
  await shows(page, [[0.2, 0.3, 'blue'], [0.3, 0.3, 'red'], [0.3, 0.7, 'green']]);

  // Clicking beside it lets go, and clicking on it selects it again.
  await page.mouse.click(...at(0.8, 0.8));
  await expect(page.getByTestId('placement')).toHaveCount(0);
  await page.mouse.click(...at(0.25, 0.4));
  await expect(page.getByTestId('placement')).toBeVisible();
  for (let i = 0; i < 3; i++) await button(page, 'Undo').click();
  await shows(page, [[0.25, 0.3, 'red'], [0.75, 0.3, 'green']]);
});

test('a frozen frame stays, and the video goes on after it', async ({ page }) => {
  await openVideoStudio(page, fixture('numbered.mp4'), ['numbered.mp4']);
  await page.locator('h1').first().click();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => seconds(page)).toBe(1);
  await button(page, 'Freeze').click();
  await expect(clips(page)).toHaveCount(3);
  for (const [presses, value] of [[1, 30], [1, 30], [2, 60]] as const) {
    for (let i = 0; i < presses; i++) await page.keyboard.press('ArrowRight');
    await expect.poll(() => number(page)).toBe(value);
  }
  await settled(page);
  await page.getByLabel('Length (seconds)').fill('1.5');
  await page.getByLabel('Length (seconds)').press('Enter');
  await expect(clips(page).nth(1).getByRole('button')).toHaveAccessibleName(/0:01, starts at 0:01|0:02, starts at 0:01/);
});
