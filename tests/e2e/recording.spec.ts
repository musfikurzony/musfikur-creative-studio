import { expect } from '@playwright/test';
import { sine, wavFile } from './sound';
import { button, clips, openAudioStudio, openVideoStudio, seconds } from './studio';
import { fixture, test } from './test';

// Chromium's pretend microphone beeps once a second.
test.use({ launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }, permissions: ['microphone'] });

test('records, pauses, and puts the result on the timeline', async ({ page }) => {
  await openAudioStudio(page, [], []);
  await button(page, 'Record from microphone').click();
  const time = page.getByTestId('recording-time');
  await expect(time).toHaveText(/0:01/);
  await button(page, 'Pause recording').click();
  await page.waitForTimeout(150);
  const paused = await time.textContent();
  await page.waitForTimeout(400);
  expect(await time.textContent()).toBe(paused);
  await button(page, 'Continue').click();
  await expect(time).toHaveText(/0:02/);
  await button(page, 'Stop').click();
  await expect(clips(page)).toHaveCount(1);
  // The playhead moves to the end of what was recorded.
  await expect.poll(() => seconds(page)).toBeGreaterThan(1.9);
  expect(await seconds(page)).toBeLessThan(3.5);
  await expect(clips(page).first().locator('canvas')).toBeVisible();

  // The beeps are really in the file.
  await button(page, 'Analyze selection').click();
  const peak = page.getByRole('dialog').getByText(/^-?\d+\.\d dB$/).first();
  await expect(peak).toBeVisible();
  expect(parseFloat((await peak.textContent())!)).toBeGreaterThan(-30);
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(clips(page)).toHaveCount(1);
});

test('records along with the project onto a new track', async ({ page }) => {
  await openAudioStudio(page, [wavFile('music.wav', 10, 44100, sine(300))], ['music.wav']);
  await page.keyboard.press('Escape');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('r');
  await expect.poll(() => seconds(page)).toBeGreaterThan(2);
  await page.keyboard.press('r');
  await expect(page.getByTestId('lane')).toHaveCount(2);
  await expect(clips(page)).toHaveCount(2);
  // It starts where the playhead was, whatever time the devices took.
  const start = Number(await page.getByLabel('Starts at (seconds)').inputValue());
  expect(start).toBeCloseTo(1, 1);
});

test('explains a missing permission', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError'));
  });
  await openAudioStudio(page, [], []);
  await button(page, 'Record').click();
  await expect(page.getByText('The browser is blocking the microphone.').first()).toBeVisible();
  await expect(button(page, 'Record')).toBeVisible();
});

test('a voiceover is recorded in Video Studio, under the picture', async ({ page }) => {
  await openVideoStudio(page, fixture('corners.png'), ['corners.png']);
  await expect(page.getByRole('heading', { name: 'Voiceover' })).toBeVisible();
  await page.locator('h1').first().click();
  await page.keyboard.press('Home');
  await button(page, 'Record from microphone').click();
  await expect(page.getByTestId('recording-time')).toHaveText(/0:01/);
  await page.getByRole('region', { name: 'Record', exact: true }).getByRole('button', { name: 'Stop' }).click();
  await expect(clips(page)).toHaveCount(2);
  // On an audio track of its own. The picture stays as it was.
  await expect(page.getByRole('group', { name: 'Audio 1 controls' })).toBeVisible();
  await expect(clips(page).first().getByRole('button')).toHaveAccessibleName(/corners.png, 0:05, starts at 0:00/);
});
