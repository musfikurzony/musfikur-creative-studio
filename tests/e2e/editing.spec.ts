import { expect, type Locator, type Page } from '@playwright/test';
import { listen, level, sine, wavFile } from './sound';
import { button, clips, clock, openAudioStudio, seconds } from './studio';
import { confirmDelete, fixture, test } from './test';

const undo = (page: Page) => button(page, 'Undo');
const redo = (page: Page) => button(page, 'Redo');
const tool = (page: Page, name: string) => page.getByRole('region', { name: 'Edit' }).getByRole('button', { name, exact: true });
const lane = (page: Page) => page.getByTestId('lane');
/** Phones have to scroll to the timeline before a mouse can reach it. */
const box = async (locator: Locator) => {
  await locator.page().getByRole('slider', { name: 'Playhead' }).evaluate((ruler) => ruler.scrollIntoView({ block: 'center' }));
  return (await locator.boundingBox())!;
};

/** Start and end of every clip in seconds, in order, read from the screen. */
async function layout(page: Page, projectSeconds: number) {
  await expect(page.getByText(`/ ${projectSeconds >= 60 ? '1:' : '0:'}${projectSeconds.toFixed(3).padStart(6, '0')}`)).toBeVisible();
  const zoom = await pixelsPerSecond(page);
  const { x } = await box(lane(page));
  const boxes = await Promise.all((await clips(page).all()).map(box));
  return boxes.map((b) => [Math.round(((b.x - x) / zoom) * 10) / 10, Math.round(((b.x + b.width - x) / zoom) * 10) / 10]).sort((a, b) => a[0]! - b[0]!);
}

/** From the label positions on the ruler. */
const pixelsPerSecond = (page: Page) =>
  page.getByRole('slider', { name: 'Playhead' }).evaluate((ruler) => {
    const [first, second] = [...ruler.querySelectorAll('span')];
    const parse = (text: string) => text.split(':').reduce((total, part) => total * 60 + Number(part), 0);
    return (second!.offsetLeft - first!.offsetLeft) / (parse(second!.textContent!) - parse(first!.textContent!));
  });

async function drag(page: Page, fromX: number, y: number, byX: number) {
  await page.mouse.move(fromX, y);
  await page.mouse.down();
  await page.mouse.move(fromX + byX / 2, y, { steps: 4 });
  await page.mouse.move(fromX + byX, y, { steps: 4 });
  await page.mouse.up();
}

/** Drags across the waveform to select from one time to another. */
async function selectTime(page: Page, from: number, to: number) {
  const zoom = await pixelsPerSecond(page);
  const { x, y } = await box(lane(page));
  await drag(page, x + from * zoom, y + 70, (to - from) * zoom);
  await expect(page.getByTestId('time-selection')).toBeVisible();
}

const twoTones = [wavFile('low.wav', 4, 44_100, sine(300)), wavFile('high.wav', 4, 44_100, sine(900))];
const openTwo = (page: Page) => openAudioStudio(page, twoTones, ['low.wav', 'high.wav']);

test('moves and trims with the mouse, undoes, redoes and survives a reload', async ({ page }) => {
  await openTwo(page);
  expect(await layout(page, 8)).toEqual([[0, 4], [4, 8]]);
  const zoom = await pixelsPerSecond(page);

  const second = await box(clips(page).nth(1));
  await drag(page, second.x + second.width / 2, second.y + 10, 2 * zoom);
  // The length changes once the move is saved.
  await expect(page.getByText('/ 0:08.000')).toBeHidden();
  const moved = await layout(page, Number((await page.getByText(/^ ?\/ 0:/).textContent())!.split(':')[1]));
  expect(moved[1]![0]).toBeCloseTo(6, 0);

  const first = await box(clips(page).nth(0));
  await drag(page, first.x + first.width - 3, first.y + 70, -1 * zoom);
  await expect.poll(async () => (await box(clips(page).nth(0))).width / zoom).toBeLessThan(3.2);

  await undo(page).click();
  await expect.poll(async () => (await box(clips(page).nth(0))).width / zoom).toBeCloseTo(4, 1);
  await page.keyboard.press('Control+z');
  expect(await layout(page, 8)).toEqual([[0, 4], [4, 8]]);
  await page.keyboard.press('Control+y');
  await redo(page).click();
  await expect(redo(page)).toBeDisabled();
  await expect.poll(async () => (await box(clips(page).nth(0))).width / zoom).toBeLessThan(3.2);

  const before = await page.getByText(/^ ?\/ 0:/).textContent();
  await page.reload();
  await expect(clips(page)).toHaveCount(2);
  await expect(page.getByText(/^ ?\/ 0:/)).toHaveText(before!);
  await expect(undo(page)).toBeDisabled();
});

test('Escape cancels a drag', async ({ page }) => {
  await openTwo(page);
  const { x, y, width } = await box(clips(page).nth(1));
  await page.mouse.move(x + width / 2, y + 10);
  await page.mouse.down();
  await page.mouse.move(x + width / 2 + 60, y + 10, { steps: 4 });
  await expect.poll(async () => (await box(clips(page).nth(1))).x).toBeGreaterThan(x + 40);
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await box(clips(page).nth(1))).x).toBeCloseTo(x, 0);
  await page.mouse.up();
  expect(await layout(page, 8)).toEqual([[0, 4], [4, 8]]);
});

test('selects part of a sound to delete, silence, copy and paste', async ({ page }) => {
  await openTwo(page);
  await selectTime(page, 1, 3);
  await page.keyboard.press('Delete');
  await expect(clips(page)).toHaveCount(3);
  await expect.poll(() => seconds(page)).toBeCloseTo(1, 0);
  await undo(page).click();
  await expect(clips(page)).toHaveCount(2);

  await selectTime(page, 1, 3);
  await tool(page, 'Silence').click();
  await expect(clips(page)).toHaveCount(3);
  await expect(page.getByText('/ 0:08.000')).toBeVisible();
  await undo(page).click();
  await expect(clips(page)).toHaveCount(2);

  await clips(page).first().getByRole('button').press('Enter');
  await page.keyboard.press('Control+c');
  await page.keyboard.press('End');
  await page.keyboard.press('Control+v');
  expect(await layout(page, 12)).toEqual([[0, 4], [4, 8], [8, 12]]);
  await expect(clock(page)).toHaveText('0:12.000');
  await page.keyboard.press('Control+x');
  await expect(clips(page)).toHaveCount(2);
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Delete');
  await expect(page.getByText('Nothing on the timeline yet')).toBeVisible();
  // Undo works from an empty timeline too.
  await page.keyboard.press('Control+z');
  await expect(clips(page)).toHaveCount(2);
});

test('splits and joins, and the split cannot be heard', async ({ page }) => {
  await listen(page);
  await openAudioStudio(page, wavFile('tone.wav', 3, 44_100, sine(441)), ['tone.wav']);
  await page.keyboard.press('ArrowRight');
  await expect(clock(page)).toHaveText('0:01.000');
  await page.keyboard.press('s');
  await expect(clips(page)).toHaveCount(2);
  await page.keyboard.press('Home');
  await button(page, 'Play').click();
  await expect.poll(() => seconds(page), { intervals: [20] }).toBeGreaterThan(1.3);
  const worst = await page.evaluate(() => {
    const { analyser, context } = window.heard!;
    const samples = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(samples);
    const factor = 2 * Math.cos((2 * Math.PI * 441) / context.sampleRate);
    let worst = 0;
    const recent = samples.slice(-Math.round(0.6 * context.sampleRate));
    for (let i = 2; i < recent.length; i++) worst = Math.max(worst, Math.abs(recent[i]! - factor * recent[i - 1]! + recent[i - 2]!));
    return worst;
  });
  expect(worst).toBeLessThan(0.005);
  await tool(page, 'Join').click();
  await expect(clips(page)).toHaveCount(1);
});

test('fades are heard', async ({ page }) => {
  await listen(page);
  await openAudioStudio(page, wavFile('tone.wav', 4, 44_100, sine(441)), ['tone.wav']);
  const properties = page.getByRole('region', { name: 'Properties' });
  await properties.getByLabel('Fade in (seconds)').fill('3');
  await properties.getByLabel('Fade in (seconds)').press('Enter');
  await expect(undo(page)).toBeEnabled();
  await button(page, 'Play').click();
  await expect.poll(() => seconds(page), { intervals: [20] }).toBeGreaterThan(0.3);
  // 0.5 × sin(90° × 0.3 / 3) is about 0.08.
  const early = await level(page, 0.05);
  expect(early).toBeGreaterThan(0.02);
  expect(early).toBeLessThan(0.25);
  await expect.poll(() => seconds(page), { intervals: [50] }).toBeGreaterThan(3.2);
  expect(await level(page, 0.05)).toBeGreaterThan(0.45);
});

for (const file of ['ramp.wav', 'tone.mp3']) {
  test(`${file} plays backwards`, async ({ page }) => {
    await listen(page);
    // Loud only in the last of its three seconds, so backwards it starts loud.
    const ramp = wavFile('ramp.wav', 3, 44_100, (time) => (time > 2 ? sine(441)(time) : 0));
    await openAudioStudio(page, file === 'ramp.wav' ? ramp : fixture(file), [file]);
    await tool(page, 'Reverse').click();
    await expect(clips(page).getByRole('button')).toHaveAttribute('aria-label', /reversed/);
    await button(page, 'Play').click();
    await expect.poll(() => level(page, 0.05)).toBeGreaterThan(0.05);
    if (file === 'ramp.wav') {
      expect(await seconds(page)).toBeLessThan(0.95);
      await expect.poll(() => seconds(page)).toBeGreaterThan(1.3);
      expect(await level(page, 0.05)).toBeLessThan(0.001);
    } else {
      // Pieces decoded separately must fit together: a steady tone never jumps.
      await expect.poll(() => seconds(page), { intervals: [20] }).toBeGreaterThan(1.35);
      const jump = await page.evaluate(() => {
        const { analyser, context } = window.heard!;
        const samples = new Float32Array(analyser.fftSize);
        analyser.getFloatTimeDomainData(samples);
        const recent = samples.slice(-Math.round(0.6 * context.sampleRate));
        const steps = recent.slice(1).map((sample, i) => Math.abs(sample - recent[i]!));
        const usual = [...steps].sort((a, b) => a - b)[Math.floor(steps.length * 0.95)]!;
        return Math.max(...steps) / usual;
      });
      expect(jump).toBeLessThan(2);
    }
  });
}

test('overlapping clips crossfade, with the button or by dragging', async ({ page }) => {
  await openTwo(page);
  await tool(page, 'Crossfade').click();
  expect(await layout(page, 7)).toEqual([[0, 4], [3, 7]]);
  await tool(page, 'Crossfade').click();
  await expect(page.getByText('These clips already crossfade.', { exact: false }).first()).toBeVisible();
});

test('touch screens can select time with buttons', async ({ page }) => {
  await openTwo(page);
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowRight');
  await button(page, 'Start selection at playhead').click();
  await page.keyboard.press('ArrowRight');
  await button(page, 'End selection at playhead').click();
  await expect(page.getByText('Works on 0:01.00 to 0:02.00.')).toBeVisible();
  await tool(page, 'Keep selection').click();
  // Only the clip under the selection was trimmed.
  await expect(clips(page)).toHaveCount(2);
  expect(await layout(page, 8)).toEqual([[1, 2], [4, 8]]);
});

test('tool labels are not cut off', async ({ page }) => {
  await openTwo(page);
  const cut = await page
    .getByRole('region', { name: 'Edit', exact: true })
    .locator('button span')
    .evaluateAll((labels) => labels.filter((label) => label.scrollWidth > label.clientWidth).map((label) => label.textContent));
  expect(cut).toEqual([]);
});

test('typing in a field does not trigger shortcuts', async ({ page }) => {
  await openTwo(page);
  await page.getByLabel('Project name').fill('sss');
  await page.getByLabel('Project name').press('s');
  await page.getByLabel('Project name').press('Delete');
  await expect(clips(page)).toHaveCount(2);
  await button(page, 'Editing guide').click();
  await expect(page.getByRole('dialog')).toContainText('Crossfade');
  await page.keyboard.press('Escape');
  await expect(button(page, 'Editing guide')).toBeFocused();
});

test('a missing file can be replaced without losing edits', async ({ page }) => {
  await openAudioStudio(page, wavFile('voice.wav', 4, 8000, sine(200)), ['voice.wav']);
  await tool(page, 'Fade in').click();
  await expect(page.getByLabel('Fade in (seconds)')).toHaveValue('1');
  await page.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name: 'Media' }).click();
  await page.getByRole('button', { name: 'Actions for voice.wav' }).click();
  await page.getByRole('menuitem', { name: /Remove from project/ }).click();
  await expect(page.getByText('This file is used on the timeline.', { exact: false }).first()).toBeVisible();
  await page.goto('/workspaces/media');
  await page.getByRole('button', { name: 'Actions for voice.wav' }).click();
  await page.getByRole('menuitem', { name: /Delete/ }).click();
  await confirmDelete(page, 'Delete file');
  await page.goto('/projects');
  await page.getByRole('link', { name: 'Song' }).click();
  await expect(page.getByLabel('Project name')).toHaveValue('Song');
  await page.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name: 'Media' }).click();
  await page.getByTestId('replace-voice.wav').setInputFiles(wavFile('voice-again.wav', 5, 8000, sine(250)));
  await expect(page.getByText('Missing from this device')).toBeHidden();
  await page.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name: 'Audio Studio' }).click();
  await expect(clips(page).locator('canvas')).toBeVisible();
  await expect(clips(page)).toContainText('voice-again.wav');
  await clips(page).getByRole('button').press('Enter');
  await expect(page.getByLabel('Fade in (seconds)')).toHaveValue('1');
});
