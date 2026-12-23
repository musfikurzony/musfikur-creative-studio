import { expect, type Locator, type Page } from '@playwright/test';
import { level, listen, sine, wavFile } from './sound';
import { button, clips, openAudioStudio, seconds } from './studio';
import { test } from './test';

const track = (page: Page, name: string) => page.getByRole('group', { name: `${name} controls` });
const lanes = (page: Page) => page.getByTestId('lane');
const box = async (locator: Locator) => {
  await locator.scrollIntoViewIfNeeded();
  return (await locator.boundingBox())!;
};

/** Together these peak at 0.45. A quiet tone on the first track and a loud one on the second, both starting at 0. */
async function openMix(page: Page) {
  await listen(page);
  await openAudioStudio(page, [wavFile('quiet.wav', 20, 44100, sine(300, 0.1)), wavFile('loud.wav', 20, 48000, sine(900, 0.4))], ['quiet.wav']);
  await button(page, 'Add audio track').click();
  await expect(lanes(page)).toHaveCount(2);
  await page.getByRole('button', { name: 'Add loud.wav to timeline' }).click();
  await expect(lanes(page).nth(1).locator('[data-clip-id]')).toHaveCount(1);
}

const hears = (page: Page, low: number, high: number) =>
  expect.poll(async () => { const value = await level(page, 0.05); return value >= low && value <= high; }, { intervals: [50] }).toBe(true);

test('mute, solo and volume change what is heard while playing', async ({ page }) => {
  await openMix(page);
  await button(page, 'Go to start').click();
  await button(page, 'Play').click();
  const times: number[] = [];
  await hears(page, 0.44, 0.46);
  times.push(await seconds(page));
  await track(page, 'Audio 2').getByRole('button', { name: 'Mute' }).click();
  await hears(page, 0.09, 0.11);
  times.push(await seconds(page));
  await track(page, 'Audio 2').getByRole('button', { name: 'Mute' }).click();
  await track(page, 'Audio 2').getByRole('button', { name: 'Solo' }).click();
  await hears(page, 0.39, 0.41);
  times.push(await seconds(page));
  // Half as loud: 12 steps of 0.5 dB.
  const volume = track(page, 'Audio 2').getByRole('slider', { name: 'Volume' });
  await volume.focus();
  for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowLeft');
  await expect(volume).toHaveAttribute('aria-valuetext', '-6.0 dB');
  await hears(page, 0.19, 0.21);
  times.push(await seconds(page));
  // None of this stopped the sound or made it start again: time only went forwards, and still does.
  await expect(button(page, 'Pause')).toBeVisible();
  // The first may be 0: the clock allows for the delay of the speakers, and the test listens before that.
  expect(times.every((time, index) => index === 0 || time > times[index - 1]!)).toBe(true);
  await expect.poll(() => seconds(page)).toBeGreaterThan(times.at(-1)!);

  await page.reload();
  await expect(volume).toHaveAttribute('aria-valuetext', '-6.0 dB');
  await expect(track(page, 'Audio 2').getByRole('button', { name: 'Solo' })).toHaveAttribute('aria-pressed', 'true');
});

test('a clip can be dragged to another track, and back with undo', async ({ page }) => {
  await openMix(page);
  // Shorten the first sound so there is room next to it.
  const first = await box(clips(page).first());
  await page.mouse.move(first.x + 60, first.y + 10);
  await page.mouse.down();
  const lane = await lanes(page).nth(1).boundingBox();
  await page.mouse.move(first.x + 80, lane!.y + 40, { steps: 5 });
  await page.mouse.move(first.x + 60, lane!.y + 40, { steps: 5 });
  await page.mouse.up();
  await expect(lanes(page).nth(0).locator('[data-clip-id]')).toHaveCount(0);
  await expect(lanes(page).nth(1).locator('[data-clip-id]')).toHaveCount(2);
  await button(page, 'Undo').click();
  await expect(lanes(page).nth(0).locator('[data-clip-id]')).toHaveCount(1);
});

test('a locked track refuses changes and says why', async ({ page }) => {
  await openMix(page);
  await track(page, 'Audio 1').getByRole('button', { name: 'Lock' }).click();
  await expect(track(page, 'Audio 1').getByRole('button', { name: 'Lock' })).toHaveAttribute('aria-pressed', 'true');
  await clips(page).first().getByRole('button').click();
  await page.keyboard.press('Delete');
  await expect(page.getByText('“Audio 1” is locked.').first()).toBeVisible();
  await expect(clips(page)).toHaveCount(2);
});

test('tracks can be renamed, reordered and deleted', async ({ page }) => {
  await openMix(page);
  const names = () => page.getByLabel('Track name').evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).value));
  await page.getByLabel('Track name').nth(1).fill('Music');
  await page.keyboard.press('Enter');
  await expect(track(page, 'Music')).toBeVisible();
  await track(page, 'Music').getByRole('button', { name: 'Actions for Music' }).click();
  await page.getByRole('menuitem', { name: 'Move up' }).click();
  await expect.poll(names).toEqual(['Music', 'Audio 1']);
  await track(page, 'Music').getByRole('button', { name: 'Actions for Music' }).click();
  await page.getByRole('menuitem', { name: 'Delete track' }).click();
  await expect.poll(names).toEqual(['Audio 1']);
  await expect(clips(page)).toHaveCount(1);
  await button(page, 'Undo').click();
  await expect.poll(names).toEqual(['Music', 'Audio 1']);
});

test('a track can be dragged to a new place', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Phones use the menu');
  await openMix(page);
  const handle = (await track(page, 'Audio 2').locator('span').first().boundingBox())!;
  const target = (await lanes(page).nth(0).boundingBox())!;
  await page.mouse.move(handle.x + 8, handle.y + 12);
  await page.mouse.down();
  await page.mouse.move(handle.x + 8, target.y + 20, { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => page.getByLabel('Track name').first().inputValue()).toBe('Audio 2');
});

test('clips snap to the grid', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Mouse only');
  await openAudioStudio(page, [wavFile('a.wav', 10, 8000, sine(300))], ['a.wav']);
  await button(page, 'Snap to grid').click();
  const clip = await box(clips(page).first());
  const zoom = clip.width / 10;
  await page.mouse.move(clip.x + 60, clip.y + 10);
  await page.mouse.down();
  await page.mouse.move(clip.x + 60 + zoom, clip.y + 10, { steps: 4 });
  await page.mouse.move(clip.x + 60 + 2 * zoom + 5, clip.y + 10, { steps: 4 });
  await page.mouse.up();
  await expect(page.getByLabel('Starts at (seconds)')).toHaveValue('2');
});
