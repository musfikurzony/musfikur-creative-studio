import { expect, type Page } from '@playwright/test';
import { listen } from './sound';
import { button, clips, number, openVideoStudio, pixel, seconds, settled, watchPreview } from './studio';
import { fixture, test } from './test';

const track = (page: Page, name: string) => page.getByRole('group', { name: `${name} controls` });
const lanes = (page: Page) => page.getByTestId('lane');
const showsNumber = (page: Page, value: number) => expect.poll(() => number(page)).toBe(value);
const isGreen = (page: Page) => expect.poll(async () => { const [red, green] = await pixel(page, 0.5, 0.5); return red < 60 && green > 200; }).toBe(true);
const key = (page: Page, name: string, times = 1) => Array.from({ length: times }).reduce<Promise<void>>((before) => before.then(() => page.keyboard.press(name)), Promise.resolve());

test.beforeEach(({ page }) => watchPreview(page));

test('a video shows its exact frames, with pictures and sound on the timeline', async ({ page }) => {
  await openVideoStudio(page, fixture('numbered.mp4'), ['numbered.mp4']);
  await expect(clips(page).getByTestId('filmstrip')).toHaveAttribute('data-drawn', /^(\d+)\/\1$/);
  await expect(clips(page).locator('canvas')).toHaveCount(2);
  await page.locator('h1').first().click();
  await key(page, 'ArrowRight', 2);
  await showsNumber(page, 60);
  await key(page, '.', 7);
  await showsNumber(page, 67);
  await key(page, ',');
  await showsNumber(page, 66);
  await key(page, 'End');
  await showsNumber(page, 119);

  // Still the same after a reload.
  await page.reload();
  await expect(clips(page)).toHaveCount(1);
  await expect.poll(() => page.getByTestId('preview').getAttribute('data-frame')).toBe('0');
});

test('picture and sound stay together while playing and after jumping', async ({ page }) => {
  await listen(page);
  await openVideoStudio(page, fixture('numbered.mp4'), ['numbered.mp4']);
  await page.locator('h1').first().click();
  await key(page, '.', 10);
  await button(page, 'Play').click();
  /** Beeps start exactly when the numbers 30, 60 and 90 appear. Both are timed on the same clock. */
  const result = await page.evaluate(async () => {
    const seen = new Map<number, number>();
    const beeps: number[] = [];
    const behind: number[] = [];
    const samples = new Float32Array(32768);
    const start = performance.now();
    while (performance.now() - start < 3200) {
      await new Promise(requestAnimationFrame);
      const heard = window.heard;
      if (!heard) continue;
      const now = heard.context.currentTime;
      const value = window.readNumber();
      if (!seen.has(value)) seen.set(value, now);
      const [minutes, rest] = document.querySelector('[data-testid=clock]')!.textContent!.trim().split(':');
      behind.push((Number(minutes) * 60 + Number(rest)) * 30 - value);
      heard.analyser.getFloatTimeDomainData(samples);
      const from = samples.length - Math.round(0.2 * heard.context.sampleRate);
      // Quiet for a while, then loud: the start of a beep.
      const first = samples.findIndex((sample, index) => index >= from && Math.abs(sample) > 0.2);
      if (first < 0 || samples.slice(first - 4000, first - 200).some((sample) => Math.abs(sample) > 0.05)) continue;
      const time = now - (samples.length - first) / heard.context.sampleRate;
      if (!beeps.some((other) => Math.abs(other - time) < 0.5)) beeps.push(time);
    }
    const flashes = [30, 60, 90].map((frame) => Math.min(...[...seen].filter(([value]) => value >= frame).map(([, time]) => time)));
    return { offsets: flashes.map((time, index) => time - beeps[index]!), behind: behind.sort((a, b) => a - b), shown: seen.size };
  });
  for (const offset of result.offsets) expect(Math.abs(offset)).toBeLessThan(0.08);
  expect(result.behind[Math.floor(result.behind.length * 0.9)]).toBeLessThan(3);
  expect(result.behind[0]).toBeGreaterThan(-1.5);

  // Backwards while playing.
  await key(page, 'Home');
  await expect.poll(async () => { const value = await number(page); return value > 4 && value < 60; }, { intervals: [20] }).toBe(true);
  await button(page, 'Pause').click();
  // The last frame may still be on its way when the button was pressed. It has to arrive.
  // The clock shows whole milliseconds, and a new frame may begin within the last one.
  const time = await seconds(page);
  const due = [Math.floor(time * 30), Math.floor((time + 0.000999) * 30)];
  await expect.poll(async () => due.includes(await number(page))).toBe(true);
  await settled(page);
  expect(due).toContain(await number(page));
});

test('cuts, speed and direction show in the preview without gaps', async ({ page }) => {
  await openVideoStudio(page, fixture('numbered.mp4'), ['numbered.mp4']);
  await page.locator('h1').first().click();
  // Keep 0 to 1 and 3 to 4 seconds.
  await key(page, 'ArrowRight');
  await key(page, 's');
  await expect(clips(page)).toHaveCount(2);
  await key(page, 'ArrowRight', 2);
  await key(page, 's');
  await expect(clips(page)).toHaveCount(3);
  await clips(page).nth(1).getByRole('button').click();
  await key(page, 'Delete');
  await expect(clips(page)).toHaveCount(2);
  await key(page, 'Home');
  await key(page, '.', 2);
  await showsNumber(page, 2);
  await button(page, 'Play').click();
  const shown = await page.evaluate(async () => {
    const values: number[] = [];
    while (values.at(-1) !== 119 && values.length < 400) {
      await new Promise(requestAnimationFrame);
      values.push(window.readNumber());
    }
    return [...new Set(values)];
  });
  // Black would read as 0, and the part that was cut out has the numbers 30 to 89.
  expect(shown.filter((value) => value < 2 || (value >= 30 && value < 90))).toEqual([]);
  expect(shown).toEqual([...shown].sort((a, b) => a - b));
  await expect(button(page, 'Play')).toBeVisible();

  // The second half backwards, and twice as fast.
  await clips(page).nth(1).getByRole('button').click();
  await page.getByLabel('Play backwards').click();
  await expect(page.getByLabel('Play backwards')).toBeChecked();
  await page.getByLabel('Speed (%)').fill('200');
  await page.getByLabel('Speed (%)').press('Enter');
  await expect(clips(page).nth(1).getByRole('button')).toHaveAccessibleName(/reversed/);
  await page.locator('h1').first().click();
  await key(page, 'Home');
  await key(page, 'ArrowRight');
  await showsNumber(page, 119);
  await key(page, '.', 5);
  await showsNumber(page, 109);
  await button(page, 'Play').click();
  await expect.poll(() => number(page), { intervals: [20] }).toBeLessThan(105);
  await expect(button(page, 'Play')).toBeVisible();
  await settled(page);
  expect(await number(page)).toBeGreaterThanOrEqual(90);
  expect(await number(page)).toBeLessThan(94);
});

test('pictures on a higher track cover the others until they are hidden', async ({ page }) => {
  await openVideoStudio(page, [fixture('numbered.mp4'), fixture('green.png')], ['numbered.mp4']);
  await button(page, 'Add video track').click();
  await expect(lanes(page)).toHaveCount(2);
  await button(page, 'Add green.png to timeline').click();
  await expect(lanes(page).nth(0).locator('[data-clip-id]')).toHaveCount(1);
  // The square image fits in the middle, and the video stays visible beside it.
  await isGreen(page);
  await page.locator('h1').first().click();
  await key(page, '.');
  await expect.poll(async () => (await pixel(page, 0.06, 0.5))[0]).toBeGreaterThan(200);
  await track(page, 'Video 2').getByRole('button', { name: 'Hide picture' }).click();
  await showsNumber(page, 1);
  await track(page, 'Video 2').getByRole('button', { name: 'Hide picture' }).click();
  await isGreen(page);
});

test('an animated GIF moves', async ({ page }) => {
  await openVideoStudio(page, fixture('blink.gif'), ['blink.gif']);
  const color = async () => ((await pixel(page, 0.5, 0.5))[0] > 128 ? 'red' : (await pixel(page, 0.5, 0.5))[2] > 128 ? 'blue' : 'other');
  await expect.poll(color).toBe('red');
  await page.locator('h1').first().click();
  await key(page, '.', 16);
  await expect.poll(color).toBe('blue');
  await key(page, '.', 15);
  await expect.poll(color).toBe('red');
});

test('the sound of a video can be detached or switched off', async ({ page }) => {
  await openVideoStudio(page, fixture('numbered.mp4'), ['numbered.mp4']);
  await button(page, 'Detach sound').click();
  await expect(lanes(page)).toHaveCount(2);
  await expect(lanes(page).nth(1).locator('canvas')).toHaveCount(1);
  await expect(lanes(page).nth(0).locator('canvas')).toHaveCount(1);
  await page.locator('h1').first().click();
  await key(page, 'Control+z');
  await expect(lanes(page)).toHaveCount(1);
  await expect(lanes(page).nth(0).locator('canvas')).toHaveCount(2);

  // Audio Studio offers the sound of the same file.
  await page.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name: 'Audio Studio' }).click();
  await page.getByRole('button', { name: 'Add numbered.mp4 to timeline' }).click();
  await expect(track(page, 'Audio 1')).toBeVisible();
  await expect(lanes(page).nth(1).locator('canvas')).toHaveCount(1);
});

test('a missing video is explained and the rest keeps working', async ({ page }) => {
  await openVideoStudio(page, [fixture('numbered.mp4'), fixture('green.png')], ['green.png', 'numbered.mp4']);
  await page.evaluate(async () => {
    const [{ name }] = await indexedDB.databases() as [{ name: string }];
    const database = await new Promise<IDBDatabase>((resolve) => { const open = indexedDB.open(name); open.onsuccess = () => resolve(open.result); });
    const stores = [...database.objectStoreNames];
    const store = stores.find((n) => /file|blob/i.test(n))!;
    const transaction = database.transaction(store, 'readwrite');
    transaction.objectStore(store).clear();
    await new Promise((resolve) => (transaction.oncomplete = resolve));
    database.close();
  });
  await page.reload();
  await expect(page.getByRole('status').filter({ hasText: 'green.png' })).toContainText('missing from this device');
  await page.locator('h1').first().click();
  await key(page, 'End');
  await expect(page.getByRole('status').filter({ hasText: 'numbered.mp4' })).toContainText('missing from this device');
});

test('videos still show in browsers that cannot decode single frames', async ({ page }) => {
  await page.addInitScript(() => Reflect.deleteProperty(window, 'VideoDecoder'));
  await openVideoStudio(page, fixture('numbered.mp4'), ['numbered.mp4']);
  await page.locator('h1').first().click();
  await key(page, 'ArrowRight');
  await showsNumber(page, 30);
  await button(page, 'Play').click();
  await expect.poll(() => number(page), { intervals: [20] }).toBeGreaterThan(60);
});
