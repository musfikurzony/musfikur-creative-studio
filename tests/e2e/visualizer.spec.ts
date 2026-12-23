import { expect, type Page } from '@playwright/test';
import { sine, wavFile } from './sound';
import { button, clips, expectSame, openSection, pixel, seek, seconds, set, settled, slider, watchPreview } from './studio';
import { createProject, fixture, noSidewaysScroll, test } from './test';

// Silence, then low tones with a drum every half second.
const song = wavFile('song.wav', 8, 48_000, (time) =>
  time < 4 ? 0 : 0.35 * Math.sin(2 * Math.PI * 70 * time) * Math.exp(-(time % 0.5) * 6) + 0.12 * Math.sin(2 * Math.PI * 440 * time) + 0.08 * Math.sin(2 * Math.PI * 5000 * time),
);
const designs = (page: Page) => page.getByRole('region', { name: 'Designs' });
const design = (page: Page, name: string) => designs(page).getByRole('button', { name, exact: true });

async function openVisualizer(page: Page, files: Parameters<ReturnType<Page['getByTestId']>['setInputFiles']>[0], names: string[], format?: string) {
  await createProject(page, 'Song', format);
  await page.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name: /Visualizer/ }).click();
  await page.getByTestId('media-picker').setInputFiles(files);
  for (const [index, name] of names.entries()) {
    await page.getByRole('button', { name: `Add ${name} to timeline` }).click();
    await expect(clips(page)).toHaveCount(index + 1);
  }
}
const add = async (page: Page, name: string) => {
  const before = await clips(page).count();
  await design(page, name).click();
  await expect(clips(page)).toHaveCount(before + 1);
};
/** Small picture of the preview, as numbers. */
const look = async (page: Page) => {
  await settled(page);
  return page.evaluate(() => window.pixels(Array.from({ length: 1600 }, (_, i) => [((i % 40) + 0.5) / 40, (Math.floor(i / 40) + 0.5) / 40] as [number, number])).flat());
};
const difference = (a: number[], b: number[]) => a.reduce((sum, value, i) => sum + Math.abs(value - b[i]!), 0) / a.length;
const light = (values: number[]) => values.reduce((a, b) => a + b) / values.length;

test.beforeEach(({ page }) => watchPreview(page));

test('every design moves with the sound of the project', async ({ page }) => {
  await openVisualizer(page, [song], ['song.wav']);
  await add(page, 'Neon bars');
  await seek(page, 'Home');
  await seek(page, 'ArrowRight', 3);
  const names = await designs(page).locator('.grid button').allTextContents();
  expect(names).toHaveLength(17);
  const silent = new Map<string, number[]>();
  for (const name of names) {
    await design(page, name).click();
    await expect(design(page, name)).toBeEnabled();
    await expect(page.getByText('Saved on this device').first()).toBeAttached();
    silent.set(name, await look(page));
  }
  await seek(page, 'ArrowRight', 3);
  for (const name of names) {
    if (name === 'Lyrics') continue;
    await design(page, name).click();
    await expect.poll(async () => difference(await look(page), silent.get(name)!), { message: name }).toBeGreaterThan(0.25);
  }
});

test('the picture follows the sound while it plays, and a saved picture is the same', async ({ page }) => {
  await openVisualizer(page, [song], ['song.wav']);
  await add(page, 'Neon bars');
  await seek(page, 'Home');
  await seek(page, 'ArrowRight', 3);
  // Only the row of resting bars.
  const resting = light(await look(page));
  await button(page, 'Play').click();
  const began = await page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        const watch = () => {
          // Above the place where the bars rest.
          const lit = window.pixels(Array.from({ length: 40 }, (_, i) => [0.1 + i * 0.02, 0.8] as [number, number])).some((color) => Math.max(...color) > 80);
          if (lit) resolve(document.querySelector('[data-testid=clock]')!.textContent!);
          else requestAnimationFrame(watch);
        };
        watch();
      }),
  );
  const at = Number(began.trim().split(/[:\s/]/)[1]);
  expect(at).toBeGreaterThan(3.9);
  expect(at).toBeLessThan(4.2);
  await button(page, 'Pause').click();
  await expect.poll(async () => light(await look(page))).toBeGreaterThan(resting + 2);
  await expectSame(page);
});

test('a saved 4K picture shows the same', async ({ page }) => {
  await openVisualizer(page, [song], ['song.wav'], 'landscape-4k');
  await add(page, 'Halo');
  await seek(page, 'Home');
  await seek(page, 'ArrowRight', 5);
  await expectSame(page, [3840, 2160]);
  await design(page, 'Sparks').click();
  await expectSame(page, [3840, 2160]);
});

test('settings change what is seen', async ({ page }) => {
  await openVisualizer(page, [song], ['song.wav']);
  await add(page, 'Neon bars');
  await seek(page, 'Home');
  await seek(page, 'ArrowRight', 5);
  const before = await look(page);
  await openSection(page, 'Reaction to sound');
  await set(page, 'Bass', 'Home');
  await expect(page.getByText('0%', { exact: true }).first()).toBeAttached();
  await expect.poll(async () => light(await look(page))).toBeLessThan(light(before) - 0.5);
  await button(page, 'Undo').click();
  await expect.poll(async () => difference(await look(page), before)).toBeLessThan(0.05);
  await openSection(page, 'Design');
  await set(page, 'Bars', 'Home');
  await expect.poll(async () => difference(await look(page), before)).toBeGreaterThan(1);
  await page.getByLabel('Kind').selectOption('Equalizer lights');
  await expect(slider(page, 'Columns')).toBeVisible();
  await page.getByLabel('Detail (FFT size)').selectOption({ index: 0 });
  await page.reload();
  await clips(page).filter({ hasText: 'Equalizer lights' }).locator('[data-clip-button]').click();
  await expect(page.getByLabel('Detail (FFT size)')).toHaveValue('1024');
});

test('it can listen to a single track', async ({ page }) => {
  const [low, high] = [wavFile('low.wav', 6, 48_000, sine(80)), wavFile('high.wav', 6, 48_000, sine(6000))];
  await openVisualizer(page, [low, high], ['low.wav']);
  await seek(page, 'Home');
  await button(page, 'Add high.wav at the playhead').click();
  await expect(clips(page)).toHaveCount(2);
  await add(page, 'Neon bars');
  await seek(page, 'ArrowRight', 2);
  // The left third of the bars is for low sounds, the right third for high ones.
  const sides = async () => {
    await settled(page);
    return page.evaluate(() => {
      const lit = (from: number) => window.pixels(Array.from({ length: 60 }, (_, i) => [from + i * 0.005, 0.75] as [number, number])).some((color) => Math.max(...color) > 90);
      return [lit(0.06), lit(0.64)];
    });
  };
  await expect.poll(sides).toEqual([true, true]);
  await openSection(page, 'Reaction to sound');
  await page.getByLabel('Listens to').selectOption('Audio 1');
  await expect.poll(sides).toEqual([true, false]);
  await page.getByLabel('Listens to').selectOption('Audio 2');
  await expect.poll(sides).toEqual([false, true]);
});

test('a background goes behind and a logo in front', async ({ page }) => {
  await openVisualizer(page, [fixture('tone.wav'), fixture('corners.png')], ['tone.wav']);
  await add(page, 'Record');
  await page.getByLabel('Image', { exact: true }).selectOption('corners.png');
  // The record turns, but at the start it stands upright: red is at the top left of the middle.
  await seek(page, 'Home');
  await expect.poll(async () => (await pixel(page, 0.45, 0.42))[0]).toBeGreaterThan(200);
  await page.getByLabel('Put behind everything').selectOption('corners.png');
  await expect(clips(page)).toHaveCount(3);
  await expect.poll(() => pixel(page, 0.03, 0.97)).toEqual([0, 0, 255]);
  await page.getByLabel('Add as a logo').selectOption('corners.png');
  await expect(clips(page)).toHaveCount(4);
  await expect.poll(async () => (await pixel(page, 0.93, 0.15)).every((value) => value < 30)).toBe(true);
  await expectSame(page);
});

test('lyrics appear when they are sung, and can be timed by ear', async ({ page }) => {
  await openVisualizer(page, [song], ['song.wav']);
  await add(page, 'Lyrics');
  await page.getByTestId('lyrics-picker').setInputFiles({ name: 'song.lrc', mimeType: 'text/plain', buffer: Buffer.from('[00:02.00]First\n[00:05.00]Second words') });
  const field = page.getByRole('textbox', { name: /Lyrics/ });
  await expect(field).toHaveValue('[00:02.00] First\n[00:05.00] Second words');
  await seek(page, 'Home');
  await seek(page, 'ArrowRight', 3);
  const first = await look(page);
  await seek(page, 'ArrowRight', 3);
  expect(difference(await look(page), first)).toBeGreaterThan(1);
  await expectSame(page);
  await button(page, 'Set times by ear').click();
  await expect.poll(() => seconds(page)).toBeGreaterThan(0.5);
  await button(page, 'First').click();
  await expect.poll(() => seconds(page)).toBeGreaterThan(1.4);
  await button(page, 'Second words').click();
  await expect(field).toHaveValue(/^\[00:0[01]\.\d\d\] First\n\[00:0[12]\.\d\d\] Second words$/);
  await field.fill('One\nTwo');
  await button(page, 'Save lyrics').click();
  await expect(field).toHaveValue('[00:00.00] One\n[00:04.00] Two');
});

test('says so when the sound is missing and fits the screen', async ({ page }) => {
  await openVisualizer(page, [], []);
  await expect(page.getByText('Add a song to the timeline first', { exact: false }).first()).toBeVisible();
  await noSidewaysScroll(page);
});
