import { expect, type Page } from '@playwright/test';
import { createProject, fixture, noSidewaysScroll, test } from './test';
import { level, listen, sine, wavFile } from './sound';

type Files = Parameters<ReturnType<Page['getByTestId']>['setInputFiles']>[0];

async function openAudioStudio(page: Page, files: Files, names: string[]) {
  await createProject(page, 'Song');
  await page.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name: 'Audio Studio' }).click();
  await page.getByTestId('audio-picker').setInputFiles(files);
  for (const [index, name] of names.entries()) {
    await page.getByRole('button', { name: `Add ${name} to timeline` }).click();
    await expect(clips(page)).toHaveCount(index + 1);
  }
}

const clips = (page: Page) => page.locator('[data-clip-id]');
const clock = (page: Page) => page.getByTestId('clock');
const seconds = async (page: Page) => {
  const [minutes, rest] = ((await clock(page).textContent()) ?? '').trim().split(':');
  return Number(minutes) * 60 + Number(rest);
};
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
/** How much of a clip's waveform picture is drawn on. */
const inkShare = (page: Page) =>
  clips(page)
    .locator('canvas')
    .first()
    .evaluate((canvas: HTMLCanvasElement) => {
      const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
      let drawn = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i]) drawn++;
      return drawn / (data.length / 4);
    });

test('plays the timeline with a waveform, pauses, and stops at the end', async ({ page }) => {
  await listen(page);
  await openAudioStudio(page, wavFile('note.wav', 3, 44_100, sine(440)), ['note.wav']);
  await expect(clips(page).locator('canvas')).toBeVisible();
  expect(await inkShare(page)).toBeGreaterThan(0.2);
  // The name sits above the waveform, not on it.
  const name = (await clips(page).getByText('note.wav').boundingBox())!;
  expect(name.y + name.height).toBeLessThanOrEqual((await clips(page).locator('canvas').boundingBox())!.y + 1);

  await button(page, 'Play').click();
  await expect.poll(() => level(page)).toBeGreaterThan(0.45);
  await expect.poll(() => seconds(page)).toBeGreaterThan(0.5);
  await button(page, 'Pause').click();
  const paused = await seconds(page);
  await expect.poll(() => level(page)).toBe(0);
  expect(await seconds(page)).toBe(paused);

  await button(page, 'Play').click();
  await expect.poll(() => seconds(page)).toBeGreaterThan(paused);
  await expect(button(page, 'Play')).toBeVisible();
  await expect(clock(page)).toHaveText('0:03.000');
  // Playing again from the end starts over.
  await button(page, 'Play').click();
  await expect.poll(() => seconds(page)).toBeLessThan(2);
});

test('the playhead shows what is being heard', async ({ page }) => {
  await listen(page);
  // Silence, then a tone from exactly 1 second. The second file starts at 2 and is heard from exactly 3.
  const late = (time: number) => (time >= 1 ? sine(1000)(time) : 0);
  await openAudioStudio(
    page,
    [wavFile('first.wav', 2, 44_100, late), wavFile('second.wav', 2, 48_000, late)],
    ['first.wav', 'second.wav'],
  );
  await button(page, 'Play').click();
  const measure = (after: number) =>
    page.evaluate(
      (after) =>
        new Promise<number>((resolve) => {
          const clock = document.querySelector('[data-testid=clock]')!;
          const read = () => {
            const [minutes, rest] = clock.textContent!.trim().split(':');
            return Number(minutes) * 60 + Number(rest);
          };
          const samples = new Float32Array(32768);
          requestAnimationFrame(function look() {
            const position = read();
            if (window.heard && position >= after) {
              const { analyser, context } = window.heard;
              analyser.getFloatTimeDomainData(samples);
              const quiet = samples.slice(0, 512).every((sample) => Math.abs(sample) < 0.01);
              const onset = samples.findIndex((sample) => Math.abs(sample) > 0.05);
              // Where the playhead was when the tone began. The clock already allows for the speaker's delay.
              if (quiet && onset > 0) {
                resolve(position + context.outputLatency - (samples.length - onset) / context.sampleRate);
                return;
              }
            }
            requestAnimationFrame(look);
          });
        }),
      after,
    );
  expect(Math.abs((await measure(0.5)) - 1)).toBeLessThan(0.05);
  expect(Math.abs((await measure(2.6)) - 3)).toBeLessThan(0.05);
});

test('sound has no gaps or clicks where blocks and clips meet', async ({ page }) => {
  await listen(page);
  // 441 Hz for exactly one second: whole waves, so two copies in a row are one unbroken tone.
  await openAudioStudio(page, wavFile('loop.wav', 1, 44_100, sine(441)), ['loop.wav', 'loop.wav']);
  await button(page, 'Play').click();
  // Two looks, which together span block edges and the point where the clips meet.
  for (const at of [0.8, 1.4]) {
    await expect.poll(() => seconds(page), { intervals: [20] }).toBeGreaterThan(at);
    const worst = await page.evaluate(() => {
      const { analyser, context } = window.heard!;
      const samples = new Float32Array(analyser.fftSize);
      analyser.getFloatTimeDomainData(samples);
      // For a pure tone each sample follows from the two before it. Any click or gap breaks that.
      const factor = 2 * Math.cos((2 * Math.PI * 441) / context.sampleRate);
      let worst = 0;
      const recent = samples.slice(-Math.round(0.6 * context.sampleRate));
      for (let i = 2; i < recent.length; i++) worst = Math.max(worst, Math.abs(recent[i]! - factor * recent[i - 1]! + recent[i - 2]!));
      return worst;
    });
    expect(worst).toBeLessThan(0.005);
  }
});

test('MP3, FLAC and WAV play in a row, and jumping works while playing', async ({ page }) => {
  await listen(page);
  const names = ['tone.mp3', 'tone.flac', 'tone.wav'];
  await openAudioStudio(page, names.map(fixture), names);
  await expect(clips(page).locator('canvas')).toHaveCount(3);
  await button(page, 'Play').click();
  for (const at of [0.3, 2.3, 3.3]) {
    // Jump into the middle of each file.
    const box = (await page.getByRole('slider', { name: 'Playhead' }).boundingBox())!;
    const width = (await clips(page).last().boundingBox())!;
    const total = width.x + width.width - box.x;
    await page.mouse.click(box.x + (at / 4.04) * total, box.y + 10);
    await expect.poll(() => seconds(page)).toBeGreaterThan(at - 0.1);
    await expect.poll(() => level(page, 0.05)).toBeGreaterThan(0.05);
  }
});

test('keyboard, zoom, removing a clip and reload', async ({ page, isMobile }) => {
  await openAudioStudio(page, wavFile('long.wav', 90, 8000, sine(100)), ['long.wav', 'long.wav']);
  await page.getByRole('slider', { name: 'Playhead' }).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+ArrowRight');
  await expect(clock(page)).toHaveText('0:06.000');
  await page.keyboard.press('End');
  await expect(clock(page)).toHaveText('3:00.000');
  await page.keyboard.press('Home');
  await expect(clock(page)).toHaveText('0:00.000');
  await page.keyboard.press('Space');
  await expect(button(page, 'Pause')).toBeVisible();
  await page.keyboard.press('Space');
  await expect(button(page, 'Play')).toBeVisible();

  const width = async () => (await clips(page).first().boundingBox())!.width;
  const fitted = await width();
  await button(page, 'Zoom in').click();
  await expect.poll(width).toBeGreaterThan(fitted * 1.4);
  await button(page, 'Fit').click();
  await expect.poll(width).toBeCloseTo(fitted, 0);
  if (!isMobile) {
    await clips(page).first().hover();
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -300);
    await page.keyboard.up('Control');
    await expect.poll(width).toBeGreaterThan(fitted * 2);
  }
  await noSidewaysScroll(page);

  await clips(page).first().click();
  await expect(clips(page).first()).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Delete');
  await expect(clips(page)).toHaveCount(1);
  await page.reload();
  await expect(clips(page)).toHaveCount(1);
  await expect(clips(page).locator('canvas')).toBeVisible();
});

test('leaving the workspace stops the sound', async ({ page }) => {
  await listen(page);
  await openAudioStudio(page, wavFile('note.wav', 20, 44_100, sine(440)), ['note.wav']);
  await button(page, 'Play').click();
  await expect.poll(() => level(page)).toBeGreaterThan(0.45);
  await page.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name: 'Export Center' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Export Center' })).toBeVisible();
  expect(await page.evaluate(() => window.heard!.context.state)).toBe('closed');
});

test('a deleted file is explained instead of breaking the timeline', async ({ page }) => {
  await openAudioStudio(page, wavFile('gone.wav', 2, 8000, sine(100)), ['gone.wav']);
  await expect(clips(page).locator('canvas')).toBeVisible();
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('musfikur-creative-studio');
        open.onsuccess = () => {
          const tx = open.result.transaction(['mediaFiles', 'waveforms'], 'readwrite');
          tx.objectStore('mediaFiles').clear();
          tx.objectStore('waveforms').clear();
          tx.oncomplete = () => (open.result.close(), resolve());
          tx.onerror = () => reject(tx.error!);
        };
      }),
  );
  await page.reload();
  await expect(clips(page)).toContainText('Missing from this device');
  await button(page, 'Play').click();
  await expect(page.getByText('A clip can’t be played').first()).toBeVisible();
});

test('MP3 plays in browsers without WebCodecs audio', async ({ page }) => {
  await listen(page);
  await page.addInitScript(() => Reflect.deleteProperty(window, 'AudioDecoder'));
  await openAudioStudio(page, fixture('tone.mp3'), ['tone.mp3']);
  await button(page, 'Play').click();
  await expect.poll(() => level(page)).toBeGreaterThan(0.05);
  await expect(clock(page)).toHaveText(/0:02\./);
});
