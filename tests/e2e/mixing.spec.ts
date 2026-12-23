import { readFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import { level, listen, sine, wavFile } from './sound';
import { button, clips, number, openAudioStudio, openVideoStudio, pixel, seconds, settled, watchPreview } from './studio';
import { fixture, test } from './test';
import { exportNow, previewPixels, unlike, watch } from './watch';

const points = (page: Page) => page.getByTestId('volume-point');
const key = async (page: Page, name: string, times = 1) => {
  await page.locator('body').evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  for (let i = 0; i < times; i++) await page.keyboard.press(name);
};
/** The loudest sound around a moment, while playing from just before it. */
async function heardAt(page: Page, second: number) {
  await key(page, 'Home');
  await key(page, 'ArrowRight', second);
  await page.keyboard.press('Space');
  await expect.poll(() => seconds(page), { intervals: [20] }).toBeGreaterThan(second + 0.35);
  const heard = await level(page, 0.1);
  await page.keyboard.press('Space');
  return heard;
}

test('volume points change what is heard, and can be dragged', async ({ page, isMobile }) => {
  await listen(page);
  await openAudioStudio(page, wavFile('music.wav', 8, 48000, sine(440)), ['music.wav']);
  await key(page, 'Home');
  await key(page, 'ArrowRight', 2);
  await button(page, 'Keyframe for volume').click();
  await expect(points(page)).toHaveCount(1);
  await key(page, 'ArrowRight', 2);
  const volume = page.getByRole('region', { name: 'Properties' }).getByRole('slider', { name: 'Volume' }).first();
  await volume.focus();
  await page.keyboard.press('Home');
  await expect(points(page)).toHaveCount(2);
  expect(await heardAt(page, 1)).toBeGreaterThan(0.45);
  expect(await heardAt(page, 5)).toBeLessThan(0.02);
  await page.reload();
  await expect(points(page)).toHaveCount(2);

  if (isMobile) return;
  // Up to the top of the clip, which stands for +12 dB.
  const box = (await points(page).nth(1).boundingBox())!;
  await page.mouse.move(box.x + 5, box.y + 5);
  await page.mouse.down();
  await page.mouse.move(box.x + 5, box.y - 40, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => Number(await points(page).nth(1).getAttribute('data-key-value'))).toBeGreaterThan(-25);
  await points(page).nth(1).dblclick();
  await expect(points(page)).toHaveCount(1);
  await button(page, 'Undo').click();
  await expect(points(page)).toHaveCount(2);
});

test('music gets quieter while someone speaks', async ({ page }) => {
  await listen(page);
  // Speech from 3 to 5 seconds.
  const speech = (time: number) => (time > 3 && time < 5 ? sine(300, 0.05)(time) : 0);
  await openAudioStudio(page, [wavFile('speech.wav', 8, 48000, speech), wavFile('music.wav', 8, 48000, sine(1000, 0.5))], ['speech.wav']);
  await key(page, 'Home');
  await button(page, 'Add music.wav at the playhead').click();
  await expect(clips(page)).toHaveCount(2);
  const panel = page.getByRole('region', { name: 'Lower music under speech' });
  await expect(panel.getByLabel('Speech')).toContainText('Audio 1');
  await panel.getByRole('button', { name: 'Lower the music' }).click();
  await expect(points(page)).toHaveCount(4);
  expect(await heardAt(page, 1)).toBeGreaterThan(0.45);
  // 12 dB less is a quarter: 0.125, and the speech on top.
  const during = await heardAt(page, 3);
  expect(during).toBeGreaterThan(0.1);
  expect(during).toBeLessThan(0.2);
  expect(await heardAt(page, 6)).toBeGreaterThan(0.45);
});

/** Section 13 of the specification: two videos, two sounds, an image, a text, a transition and an audio effect. */
test('the sample project of the specification plays picture and sound together', async ({ page }) => {
  test.slow();
  await watchPreview(page);
  await listen(page);
  await openVideoStudio(
    page,
    [...(await Promise.all([['numbered.mp4', 'video/mp4'], ['clip.mp4', 'video/mp4'], ['corners.png', 'image/png']].map(async ([name, mimeType]) => ({ name: name!, mimeType: mimeType!, buffer: await readFile(fixture(name!)) })))), wavFile('music.wav', 3, 48000, sine(220, 0.2)), wavFile('ding.wav', 1, 48000, sine(880, 0.2))],
    ['numbered.mp4', 'clip.mp4'],
  );
  // A transition between the two videos.
  const section = page.getByRole('region', { name: 'Transitions', exact: true });
  await section.getByRole('button', { name: 'Transitions' }).click();
  await section.getByLabel('From the clip before').selectOption('Push left');
  await expect(section.getByText('as long as the clips overlap')).toBeVisible();
  // Music to the end, a sound effect over it, an image in a corner and a title.
  await key(page, 'Home');
  await button(page, 'Add music.wav at the playhead').click();
  await expect(clips(page)).toHaveCount(3);
  await button(page, 'Fill to the end of the video').click();
  await expect(page.getByText('didn’t work')).toHaveCount(0);
  await expect.poll(() => clips(page).count()).toBeGreaterThan(3);
  const count = await clips(page).count();
  await key(page, 'ArrowRight');
  await button(page, 'Add ding.wav at the playhead').click();
  await button(page, 'Add corners.png at the playhead').click();
  await expect(clips(page)).toHaveCount(count + 2);
  const size = page.getByRole('region', { name: 'Picture', exact: true }).getByRole('slider', { name: 'Size' });
  await size.focus();
  await page.keyboard.press('Home');
  await button(page, 'Title').click();
  await expect(clips(page)).toHaveCount(count + 3);
  // An effect on the music.
  await page.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name: 'Audio' }).first().click();
  await button(page, 'Add effect').click();
  await page.getByRole('menuitem', { name: 'Reverb' }).click();
  await page.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name: 'Video' }).first().click();
  await expect(clips(page)).toHaveCount(count + 3);

  // The picture follows the sound: the number in the first video is its frame, at 30 frames per second.
  const together = async () => {
    await key(page, 'Home');
    await settled(page);
    await page.keyboard.press('Space');
    const off: number[] = [];
    for (let i = 0; i < 8; i++) {
      await page.waitForTimeout(100);
      const [time, frame] = [await seconds(page), await number(page)];
      if (time > 0.2 && time < 0.95) off.push(Math.abs(time * 30 - frame));
    }
    expect(off.length).toBeGreaterThan(2);
    // Reading both takes a moment, so a few frames are allowed.
    expect(Math.max(...off)).toBeLessThan(5);
    expect(await level(page, 0.3)).toBeGreaterThan(0.05);
    await page.keyboard.press('Space');
  };
  await together();
  // The image is in the middle, over the video.
  await key(page, 'Home');
  await key(page, 'ArrowRight', 2);
  await settled(page);
  const before = await pixel(page, 0.49, 0.49);
  await page.reload();
  await settled(page);
  await expect(clips(page)).toHaveCount(count + 3);
  await together();
  await key(page, 'Home');
  await key(page, 'ArrowRight', 2);
  await expect.poll(() => pixel(page, 0.49, 0.49)).toEqual(before);
  // A finished video shows the same, and lasts as long.
  await settled(page);
  const seen = await previewPixels(page);
  await page.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name: 'Export' }).click();
  await page.getByRole('form', { name: 'Video export' }).getByLabel('Size').selectOption('1280x720');
  const length = Number(((await page.getByText(/^0:0\d\.\d, up to about/).textContent()) ?? '').slice(2, 6));
  const film = await watch(page, await exportNow(page), [2 + 0.5 / 30]);
  expect(Math.abs(film.seconds - length)).toBeLessThan(0.1);
  expect(unlike(film.frames[0]!.pixels, seen)).toBeLessThan(6);
});
