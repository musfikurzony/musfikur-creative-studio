import { expect, type Page } from '@playwright/test';
import { createProject, test } from './test';
import { button, clips, openVideoStudio, pixel, settled, watchPreview } from './studio';

const file = (name: string) => `tests/fixtures/ai/${name}`;
const go = (page: Page, name: string) => page.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name }).click();

async function openHelper(page: Page, name: string) {
  await go(page, 'AI Studio');
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click();
  return page.getByRole('region', { name, exact: true });
}
const layout = (page: Page) => clips(page).evaluateAll((all) => all.map((clip) => clip.getBoundingClientRect()).map(({ left, width }) => [left, width]));

test('writes subtitles for speech, also without a connection the second time', async ({ page, context }) => {
  test.slow();
  await openVideoStudio(page, [file('speech.mp3')], ['speech.mp3']);
  const helper = await openHelper(page, 'Automatic subtitles');
  await expect(helper).toContainText('the first time');
  await helper.getByRole('button', { name: 'Write subtitles' }).click();
  await expect(helper.getByText(/subtitles? added in English/)).toBeVisible({ timeout: 80_000 });
  const saving = page.waitForEvent('download');
  await helper.getByRole('button', { name: /Save “Subtitles” as text/ }).click();
  const text = await (await import('node:fs/promises')).readFile(await (await saving).path(), 'utf8');
  expect(text.toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ')).toContain('ask not what your country can do for you');
  await go(page, 'Video Studio');
  await expect.poll(() => clips(page).count()).toBeGreaterThan(2);

  // The model is kept on the device.
  const requests: string[] = [];
  context.on('request', (request) => requests.push(request.url()));
  const again = await openHelper(page, 'Automatic subtitles');
  await expect(again).not.toContainText('the first time');
  await again.getByRole('button', { name: 'Write subtitles' }).click();
  await expect(again.getByText(/subtitles? added in English/)).toBeVisible({ timeout: 80_000 });
  expect(requests.filter((url) => url.includes('/models/'))).toEqual([]);
  await button(page, 'Remove downloaded models (79.7 MB)').or(page.getByRole('button', { name: /Remove downloaded models/ })).click();
  await expect(again).toContainText('the first time');
});

test('a model that can’t be loaded is explained, and the other helpers work', async ({ page }) => {
  await page.route('**/models/**', (route) => route.abort());
  await openVideoStudio(page, [file('speech.mp3')], ['speech.mp3']);
  const helper = await openHelper(page, 'Automatic subtitles');
  await helper.getByRole('button', { name: 'Write subtitles' }).click();
  await expect(helper.getByRole('alert')).toContainText(/model/i);
  const pauses = await openHelper(page, 'Remove pauses');
  await pauses.getByRole('button', { name: 'Find pauses' }).click();
  await expect(pauses.getByTestId('pauses-found')).toContainText(/\d pauses? found/);
  await pauses.getByRole('button', { name: 'Remove them' }).click();
  await expect(pauses.getByRole('status')).toContainText('removed');
  await go(page, 'Video Studio');
  await expect.poll(() => clips(page).count()).toBeGreaterThan(1);
});

test('work can be stopped', async ({ page }) => {
  await page.route('**/models/**', () => undefined);
  await openVideoStudio(page, [file('person.jpg')], ['person.jpg']);
  const helper = await openHelper(page, 'Remove the background');
  await helper.getByRole('button', { name: 'Remove the background' }).click();
  await expect(helper.getByRole('status')).toContainText('Getting the picture model');
  await helper.getByRole('button', { name: 'Stop' }).click();
  await expect(helper.getByRole('button', { name: 'Remove the background' })).toBeEnabled();
  await expect(helper.getByRole('alert')).toHaveCount(0);
});

test('splits a video where its scenes change', async ({ page }) => {
  await openVideoStudio(page, [file('scenes.mp4')], ['scenes.mp4']);
  const helper = await openHelper(page, 'Split into scenes');
  await helper.getByRole('button', { name: 'Split into scenes' }).click();
  await expect(helper.getByText('Split into 3 scenes.')).toBeVisible();
  await go(page, 'Video Studio');
  await expect(clips(page)).toHaveCount(3);
  // The scenes are equally long, to the frame.
  const [a, b, c] = (await layout(page)).map(([, width]) => width!);
  expect(Math.abs(a! / b! - 1)).toBeLessThan(0.015);
  expect(Math.abs(c! / b! - 1)).toBeLessThan(0.015);
  await button(page, 'Undo').click();
  await expect(clips(page)).toHaveCount(1);
});

test('sets pictures to the beat of the music', async ({ page }) => {
  await openVideoStudio(page, [file('beat.mp3'), 'tests/fixtures/picture.png', 'tests/fixtures/green.png'], ['picture.png', 'green.png', 'beat.mp3']);
  const helper = await openHelper(page, 'Cut to the beat');
  await helper.getByRole('button', { name: 'Cut to the beat' }).click();
  await expect(helper.getByRole('status')).toContainText('2 clips set to the beat, at about 120');
  await go(page, 'Video Studio');
  await clips(page).nth(1).locator('[data-clip-button], button').first().press('Enter');
  // Every four beats of half a second.
  await expect(page.getByLabel('Starts at (seconds)')).toHaveValue(/^(1\.9[5-9]|2(\.0[0-5])?)/);
});

test('cuts a person out of a photo and leaves the rest see-through', async ({ page }) => {
  test.slow();
  await watchPreview(page);
  await openVideoStudio(page, [file('person.jpg')], ['person.jpg']);
  const helper = await openHelper(page, 'Remove the background');
  await helper.getByRole('button', { name: 'Remove the background' }).click();
  await expect(helper.getByText('The background is gone', { exact: false })).toBeVisible({ timeout: 60_000 });
  await go(page, 'Video Studio');
  await settled(page);
  // The face stays, and the corners beside the head are black, as nothing is behind them.
  await expect.poll(async () => (await pixel(page, 0.49, 0.25))[0]).toBeGreaterThan(80);
  for (const x of [0.25, 0.73]) expect(Math.max(...(await pixel(page, x, 0.05)))).toBeLessThan(25);
});

test('cuts a person out of a video, keeps its sound, and follows them into another format', async ({ page }) => {
  test.slow();
  await watchPreview(page);
  await openVideoStudio(page, [file('walk.mp4')], ['walk.mp4'], 'vertical');
  const reframe = await openHelper(page, 'Automatic reframing');
  await reframe.getByRole('button', { name: 'Reframe', exact: true }).click();
  await expect(reframe.getByText('follows the person', { exact: false })).toBeVisible({ timeout: 60_000 });
  const helper = await openHelper(page, 'Remove the background');
  await helper.getByRole('button', { name: 'Remove the background' }).click();
  await expect(helper.getByText('The background is gone', { exact: false })).toBeVisible({ timeout: 80_000 });
  await go(page, 'Video Studio');
  await expect(clips(page)).toHaveCount(2);
  await settled(page);
  // The green wall is gone everywhere.
  for (const key of ['Home', 'ArrowRight', 'ArrowRight']) {
    await page.keyboard.press(key);
    await settled(page);
    for (const [x, y] of [[0.06, 0.05], [0.94, 0.05]] as const) {
      const [red, green, blue] = await pixel(page, x, y);
      expect(green - Math.max(red, blue)).toBeLessThan(15);
    }
  }
});

test('improves light, and changes the vocals of a song and back', async ({ page }) => {
  await openVideoStudio(page, [file('person.jpg'), 'tests/fixtures/tone.wav'], ['person.jpg', 'tone.wav']);
  const colors = await openHelper(page, 'Improve light and color');
  await colors.getByRole('button', { name: 'Improve', exact: true }).click();
  await expect(colors.getByRole('status')).toContainText('Done');
  const vocals = await openHelper(page, 'Vocals');
  await vocals.getByRole('button', { name: 'Turn vocals down' }).click();
  await expect(vocals.getByRole('status')).toContainText('turned down');
  await vocals.getByRole('button', { name: 'Back to the original' }).click();
  await expect(vocals.getByRole('button', { name: 'Back to the original' })).toHaveCount(0);
});

test('explains what is needed before a helper can be used', async ({ page }) => {
  await page.goto('/workspaces/ai');
  await expect(page.getByRole('link', { name: 'Open a project to use them' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Automatic subtitles/ })).toBeDisabled();
  await createProject(page, 'Empty');
  const helper = await openHelper(page, 'Split into scenes');
  await expect(helper).toContainText('Add a video to the timeline first');
});
