import { expect, type Page } from '@playwright/test';
import { level, listen, sine, wavFile } from './sound';
import { button, clips, openAudioStudio } from './studio';
import { test } from './test';

const effects = (page: Page) => page.getByRole('region', { name: 'Effects' });
async function addEffect(page: Page, name: string) {
  await button(page, 'Add effect').click();
  await page.getByRole('menuitem', { name, exact: true }).click();
  await expect(button(page, `${name} on`)).toBeVisible();
}
const hears = (page: Page, low: number, high: number) =>
  expect
    .poll(
      async () => {
        const value = await level(page, 0.05);
        return value >= low && value <= high ? 'in range' : value;
      },
      { intervals: [50] },
    )
    .toBe('in range');

test('effects are heard, adjusted, switched and saved while playing', async ({ page }) => {
  await listen(page);
  await openAudioStudio(page, [wavFile('low.wav', 30, 44100, sine(200))], ['low.wav']);
  await button(page, 'Play').click();
  await hears(page, 0.48, 0.52);
  // The sound goes on when an effect is added.
  await addEffect(page, 'High-pass filter');
  await hears(page, 0.45, 0.52);
  const slider = effects(page).getByRole('slider', { name: 'Remove below' });
  await slider.focus();
  await page.keyboard.press('End');
  await expect(slider).toHaveAttribute('aria-valuetext', '5 kHz');
  await hears(page, 0, 0.01);
  await button(page, 'High-pass filter on').click();
  await hears(page, 0.48, 0.52);
  await expect(button(page, 'Pause')).toBeVisible();

  await button(page, 'Whole mix').click();
  await addEffect(page, 'Limiter');
  const ceiling = effects(page).getByRole('slider', { name: 'Ceiling' });
  await ceiling.focus();
  await page.keyboard.press('Home');
  await hears(page, 0.055, 0.066);

  await page.reload();
  await expect(button(page, 'High-pass filter on')).toHaveAttribute('aria-pressed', 'false');
  await expect(slider).toHaveAttribute('aria-valuetext', '5 kHz');
  await button(page, 'Play').click();
  await hears(page, 0.055, 0.066);
});

test('noise reduction learns from a selection', async ({ page }) => {
  await listen(page);
  let seed = 1;
  const noise = () => 0.05 * (((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1);
  await openAudioStudio(page, [wavFile('hiss.wav', 20, 48000, noise)], ['hiss.wav']);
  await addEffect(page, 'Noise reduction');
  await expect(button(page, 'Learn noise from selection')).toBeDisabled();
  await button(page, 'Start selection at playhead').click();
  await button(page, 'Learn noise from selection').click();
  await expect(page.getByText('Noise learned.')).toBeVisible();
  await button(page, 'Play').click();
  await hears(page, 0.001, 0.02);
});

test('clip speed, volume and pitch', async ({ page }) => {
  await listen(page);
  await openAudioStudio(page, [wavFile('tone.wav', 8, 44100, sine(440, 0.1))], ['tone.wav']);
  await page.getByLabel('Speed (%)').fill('200');
  await page.keyboard.press('Enter');
  await expect(page.getByText('/ 0:04.000')).toBeVisible();
  await button(page, 'Normalize to −1 dB').click();
  const volume = page.getByRole('region', { name: 'Properties' }).getByRole('slider', { name: 'Volume' });
  await expect(volume).toHaveAttribute('aria-valuetext', /^\+(18\.9|19\.\d) dB$/);
  await button(page, 'Play').click();
  await hears(page, 0.85, 0.93);
  await button(page, 'Undo').click();
  await button(page, 'Undo').click();
  await expect(page.getByText('/ 0:08.000')).toBeVisible();
  await expect(clips(page)).toHaveCount(1);
});

test('the analysis shows real measurements', async ({ page }) => {
  const sound = (t: number) => (t > 3 && t < 4 ? 0 : sine(1000)(t));
  await openAudioStudio(page, [wavFile('a.wav', 6, 48000, sound)], ['a.wav']);
  await button(page, 'Analyze selection').click();
  const dialog = page.getByRole('dialog', { name: 'Sound analysis' });
  await expect(dialog.getByText('-6.0 dB')).toBeVisible();
  await expect(dialog.getByText('Pauses: 1')).toBeVisible();
  await expect(dialog.getByText('No clipping found')).toBeVisible();
  await dialog.getByRole('button', { name: '0:03.0 – 0:04.0' }).click();
  await expect(page.getByTestId('clock')).toHaveText('0:03.000');
});
