import { readFile } from 'node:fs/promises';
import { expect, type Download, type Page } from '@playwright/test';
import { sine, wavFile } from './sound';
import { button, clips, openAudioStudio } from './studio';
import { test } from './test';

/** A different sound at every moment, so any shift or gap shows. */
const sweep = (level: number) => (t: number) => level * Math.sin(2 * Math.PI * (200 * t + 100 * t * t));
const openExport = async (page: Page) => {
  await page.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name: 'Export Center' }).click();
  await page.getByRole('radio', { name: 'Audio' }).check({ force: true });
  await expect(page.getByRole('form', { name: 'Audio export' })).toBeVisible();
};
const files = (page: Page) => page.getByRole('region', { name: 'Exported files' }).getByRole('listitem');

async function exportNow(page: Page, name: RegExp = /^Export (?!Center)/): Promise<Download> {
  const saved = page.waitForEvent('download');
  await page.getByRole('main').getByRole('button', { name }).click();
  return saved;
}

/** Reads a 24-bit or 16-bit WAV file without help from the app. */
async function readWav(download: Download) {
  const bytes = await readFile(await download.path());
  let [at, channels, rate, bits] = [12, 0, 0, 0];
  for (;;) {
    const id = bytes.toString('latin1', at, at + 4);
    const size = bytes.readUInt32LE(at + 4);
    at += 8;
    if (id === 'fmt ') [channels, rate, bits] = [bytes.readUInt16LE(at + 2), bytes.readUInt32LE(at + 4), bytes.readUInt16LE(at + 14)];
    if (id === 'data') {
      const step = bits / 8;
      const samples = Array.from({ length: size / step }, (_, i) => bytes.readIntLE(at + i * step, step) / 2 ** (bits - 1));
      return { channels, rate, bits, left: samples.filter((_, i) => i % channels === 0), right: samples.filter((_, i) => i % channels === channels - 1) };
    }
    at += size + (size % 2);
  }
}

/** Decodes a file with the browser and compares it with a function of time, allowing for a short delay. */
const decode = async (page: Page, download: Download, frequency: number) => {
  const data = (await readFile(await download.path())).toString('base64');
  return page.evaluate(
    async ([data, frequency]) => {
      const context = new OfflineAudioContext(1, 1, 48000);
      const sound = await context.decodeAudioData(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer);
      const samples = sound.getChannelData(0).slice(24000, 72000);
      let [re, im, power] = [0, 0, 0];
      samples.forEach((value, i) => {
        re += value * Math.cos((2 * Math.PI * frequency * i) / 48000);
        im += value * Math.sin((2 * Math.PI * frequency * i) / 48000);
        power += value * value;
      });
      const tone = (2 * Math.hypot(re, im)) / samples.length;
      return { seconds: sound.duration, channels: sound.numberOfChannels, tone, rest: Math.sqrt(Math.max(0, power / samples.length - tone ** 2 / 2)) };
    },
    [data, frequency] as const,
  );
};

test('an exported WAV matches the timeline sample by sample', async ({ page }) => {
  await openAudioStudio(page, [wavFile('a.wav', 2, 48000, sweep(0.5)), wavFile('b.wav', 1, 48000, sine(700, 0.25))], ['a.wav', 'b.wav']);
  await openExport(page);
  const download = await exportNow(page);
  expect(download.suggestedFilename()).toMatch(/\.wav$/);
  const wav = await readWav(download);
  expect(wav).toMatchObject({ channels: 2, rate: 48000, bits: 24 });
  expect(wav.left).toHaveLength(3 * 48000);
  const expected = (i: number) => (i < 96000 ? sweep(0.5)(i / 48000) : sine(700, 0.25)((i - 96000) / 48000));
  // Joins are smoothed over a few milliseconds, so only the very edges may differ.
  const wrong = wav.left.findIndex((value, i) => Math.abs(value - expected(i)) > 0.0001 && Math.min(i, Math.abs(i - 96000), 144000 - i) > 500);
  expect(wrong).toBe(-1);
  expect(wav.right).toEqual(wav.left);
  await expect(files(page).first()).toContainText('peak -6.0 dB');
});

test('part of the project, mono, normalized, and remembered settings', async ({ page }) => {
  await openAudioStudio(page, [wavFile('a.wav', 4, 44100, sweep(0.2))], ['a.wav']);
  await openExport(page);
  await page.getByLabel('How much').selectOption('part');
  await page.getByLabel('From (seconds)').fill('1');
  await page.getByLabel('To (seconds)').fill('2.5');
  await page.getByLabel('Channels').selectOption('1');
  await page.getByRole('combobox', { name: 'Quality' }).selectOption('16');
  await page.getByLabel(/^Normalize/).check();
  const wav = await readWav(await exportNow(page));
  expect(wav).toMatchObject({ channels: 1, bits: 16 });
  expect(wav.left).toHaveLength(1.5 * wav.rate);
  const peak = wav.left.reduce((most, value) => Math.max(most, Math.abs(value)), 0);
  expect(20 * Math.log10(peak)).toBeCloseTo(-1, 1);
  // One second in, the source is at a known point.
  const at = Math.round(0.4321 * wav.rate);
  expect(wav.left[at]! / peak).toBeCloseTo(sweep(1)(1 + at / wav.rate), 2);
  await expect(files(page)).toHaveCount(1);
  await page.reload();
  await expect(page.getByRole('combobox', { name: 'Quality' })).toHaveValue('16');
  await expect(page.getByLabel('Channels')).toHaveValue('1');
});

for (const [format, extension, most] of [['MP3', 'mp3', 0.01], ['FLAC', 'flac', 0.0001], ['Ogg (Opus)', 'ogg', 0.02]] as const) {
  test(`${format} files sound like the project`, async ({ page }) => {
    await openAudioStudio(page, [wavFile('a.wav', 3, 48000, sine(1000, 0.5))], ['a.wav']);
    await openExport(page);
    await page.getByRole('radio', { name: format }).check();
    const download = await exportNow(page);
    expect(download.suggestedFilename()).toMatch(new RegExp(`\\.${extension}$`));
    const sound = await decode(page, download, 1000);
    expect(sound.channels).toBe(2);
    expect(Math.abs(sound.seconds - 3)).toBeLessThan(0.06);
    expect(sound.tone).toBeCloseTo(0.5, 1);
    expect(sound.rest).toBeLessThan(most);
  });
}

test('every track as its own file, and a file goes back into the project', async ({ page }) => {
  await openAudioStudio(page, [wavFile('low.wav', 2, 48000, sine(200, 0.3)), wavFile('high.wav', 1, 48000, sine(900, 0.2))], ['low.wav']);
  await button(page, 'Add audio track').click();
  await expect(page.getByTestId('lane')).toHaveCount(2);
  await button(page, 'Add high.wav to timeline').click();
  await expect(clips(page)).toHaveCount(2);
  await openExport(page);
  await page.getByLabel('What to export').selectOption('tracks');
  await button(page, 'Export 2 files').click();
  await expect(files(page)).toHaveCount(2);
  await expect(files(page).nth(1)).toContainText('Done');
  const saved = page.waitForEvent('download');
  await files(page).nth(1).getByRole('button', { name: 'Save file' }).click();
  const wav = await readWav(await saved);
  // Both files are as long as the project, so they line up in other programs.
  expect(wav.left).toHaveLength(2 * 48000);
  expect(wav.left[24_000 + 13]).toBeCloseTo(sine(900, 0.2)(0.5 + 13 / 48000), 3);
  expect(wav.left[80_000]).toBe(0);
  await files(page).nth(0).getByRole('button', { name: 'Add to project media' }).click();
  await expect(files(page).nth(0).getByRole('button', { name: 'In project media' })).toBeVisible();
  await page.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name: 'Audio Studio' }).click();
  await expect(page.getByRole('button', { name: /Add .* - Audio 1\.wav to timeline/ })).toBeVisible();
});

test('warns about clipping, and an export can be cancelled', async ({ page }) => {
  await openAudioStudio(page, [wavFile('a.wav', 600, 8000, sine(300, 0.9))], ['a.wav']);
  await button(page, 'Whole mix').click();
  await button(page, 'Add effect').click();
  await page.getByRole('menuitem', { name: 'Amplify' }).click();
  await expect(button(page, 'Amplify on')).toBeVisible();
  await page.getByRole('region', { name: 'Effects' }).getByRole('slider').focus();
  await page.keyboard.press('End');
  await openExport(page);
  await page.getByRole('radio', { name: 'MP3' }).check();
  await page.getByRole('main').getByRole('button', { name: 'Export MP3' }).click();
  await button(page, 'Cancel export').click();
  await expect(files(page).first()).toContainText('Cancelled');
  await page.getByLabel('How much').selectOption('part');
  await page.getByLabel('To (seconds)').fill('1');
  await exportNow(page);
  await expect(files(page).first()).toContainText('The mix was too loud');
});

test('volume points are in the exported file', async ({ page }) => {
  await openAudioStudio(page, wavFile('a.wav', 4, 48000, sine(1000, 0.5)), ['a.wav']);
  await page.locator('h1').first().click();
  await page.keyboard.press('Home');
  await button(page, 'Keyframe for volume').click();
  await expect(page.getByTestId('volume-point')).toHaveCount(1);
  await page.locator('h1').first().click();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.getByRole('region', { name: 'Properties' }).getByRole('slider', { name: 'Volume' }).first().focus();
  await page.keyboard.press('Home');
  await expect(page.getByTestId('volume-point')).toHaveCount(2);
  await openExport(page);
  const { left } = await readWav(await exportNow(page));
  const peak = (second: number) => left.slice(second * 48000, second * 48000 + 480).reduce((most, value) => Math.max(most, Math.abs(value)), 0);
  // From 0 to -36 dB in two seconds, and -18 dB half way.
  expect(peak(0)).toBeCloseTo(0.5, 2);
  expect(peak(1)).toBeCloseTo(0.5 * 10 ** (-18 / 20), 2);
  expect(peak(3)).toBeCloseTo(0.5 * 10 ** (-36 / 20), 3);
});

test('an empty project explains what to do', async ({ page }) => {
  await openAudioStudio(page, [], []);
  await page.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name: 'Export Center' }).click();
  await expect(page.getByText('There is nothing on the timeline yet.')).toBeVisible();
});
