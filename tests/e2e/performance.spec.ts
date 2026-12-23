import { expect, type Page } from '@playwright/test';
import { button, clips, expectSame, number, openAudioStudio, openVideoStudio, seek, settled, watchPreview } from './studio';
import { fixture, test } from './test';

const studio = (page: Page, name: string) => page.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name }).click();

/** Reads or changes what is stored. `store` is an object store of the app's database. */
const stored = (page: Page, store: string, action: 'count' | 'clear') =>
  page.evaluate(
    async ([store, action]) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('musfikur-creative-studio');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const request = db.transaction(store, 'readwrite').objectStore(store)[action]();
      const result = await new Promise((resolve) => (request.onsuccess = () => resolve(request.result)));
      db.close();
      return result as number | undefined;
    },
    [store, action] as const,
  );

/** Makes a project with 24 tracks and 1200 clips out of one that has a single clip. */
const multiply = (page: Page) =>
  page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open('musfikur-creative-studio');
      request.onsuccess = () => resolve(request.result);
    });
    const store = db.transaction('projects', 'readwrite').objectStore('projects');
    type Stored = { tracks: { id: string; name: string }[]; clips: { id: string; trackId: string; start: number; duration: number }[] };
    const project = await new Promise<Stored>((resolve) => {
      const request = store.getAll();
      request.onsuccess = () => resolve(request.result[0] as Stored);
    });
    const [track, clip] = [project.tracks.find(({ id }) => id === project.clips[0]!.trackId)!, project.clips[0]!];
    project.tracks = Array.from({ length: 24 }, (_, i) => ({ ...track, id: crypto.randomUUID(), name: `Audio ${i + 1}` }));
    project.clips = project.tracks.flatMap(({ id }) => Array.from({ length: 50 }, (_, i) => ({ ...clip, id: crypto.randomUUID(), trackId: id, start: i * clip.duration })));
    await new Promise((resolve) => (store.put(project).onsuccess = resolve));
    db.close();
  });

/** The longest time the page did not react, in milliseconds. */
async function longestPause(page: Page, action: () => Promise<void>) {
  await page.evaluate(() => {
    const state = { last: performance.now(), longest: 0, on: true };
    Object.assign(window, { pauses: state });
    const tick = () => {
      const now = performance.now();
      state.longest = Math.max(state.longest, now - state.last);
      state.last = now;
      if (state.on) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await action();
  return page.evaluate(() => {
    const { pauses } = window as unknown as { pauses: { longest: number; on: boolean } };
    pauses.on = false;
    return pauses.longest;
  });
}

test('a project with 24 tracks and 1200 clips stays quick to use', async ({ page }, { project }) => {
  test.setTimeout(90_000);
  await openAudioStudio(page, fixture('tone.mp3'), ['tone.mp3']);
  await multiply(page);
  await page.reload();
  await expect(clips(page).first()).toBeVisible();

  const pause = await longestPause(page, async () => {
    for (let i = 0; i < 4; i++) await button(page, 'Zoom in').click();
    for (let i = 0; i < 10; i++) {
      await page.getByTestId('timeline-viewport').evaluate((element, left) => element.scrollTo({ left }), i * 300);
      await page.waitForTimeout(30);
    }
    await page.getByTestId('timeline-viewport').evaluate((element) => element.scrollTo({ left: 0 }));
    // Until the clips that were scrolled past are gone again.
    await page.waitForTimeout(300);
    const count = await clips(page).count();
    await clips(page).first().locator('[data-clip-button]').click({ position: { x: 20, y: 40 } });
    await page.keyboard.press('s');
    await expect(clips(page)).toHaveCount(count + 1);
    await page.keyboard.press('Control+z');
    await expect(clips(page)).toHaveCount(count);
  });
  // Before Phase 15 this was several seconds. Computers that run tests are slow, so there is a lot of room.
  expect(pause).toBeLessThan(1500);
  // Only what can be seen, and a little more, is on the page.
  expect(await clips(page).count()).toBeLessThan(project.name === 'mobile' ? 300 : 200);

  // Clips and tracks further away appear when they are scrolled to.
  await page.getByTestId('timeline-viewport').evaluate((element) => element.scrollTo({ left: element.scrollWidth, top: element.scrollHeight }));
  const last = page.getByTestId('lane').last().locator('[data-clip-id]').last();
  await expect(last).toBeInViewport();
});

test('a 4K video is previewed from a smaller copy, frame by frame the same, and saved from the original', async ({ page, consoleErrors }) => {
  test.setTimeout(120_000);
  await watchPreview(page);
  await page.addInitScript(() => {
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...input: unknown[]) {
      if (this.canvas.dataset['testid'] === 'preview' && input[0] instanceof VideoFrame) this.canvas.dataset['decoded'] = String(input[0].displayWidth);
      Reflect.apply(draw, this, input);
    } as typeof draw;
  });
  await openVideoStudio(page, fixture('uhd.mp4'), ['uhd.mp4']);
  await expect.poll(() => stored(page, 'smallCopies', 'count'), { timeout: 60_000 }).toBe(1);
  await expect(page.getByText('Smaller copy')).toHaveCount(0);
  // At once, without opening the project again.
  await expect(page.getByTestId('preview')).toHaveAttribute('data-decoded', '1280');
  await seek(page, 'Home');
  for (const frame of [0, 1, 2]) {
    await expect.poll(() => number(page)).toBe(frame);
    await page.keyboard.press('.');
  }
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => number(page)).toBe(33);
  await expectSame(page);

  // Without the original there is still a preview, so it does come from the copy. A saved picture needs the original.
  await stored(page, 'mediaFiles', 'clear');
  await page.reload();
  await settled(page);
  await seek(page, 'ArrowRight');
  await expect.poll(() => number(page)).toBe(30);
  await button(page, 'Save this picture').click();
  await expect(page.getByText('The picture wasn’t saved', { exact: true })).toBeVisible();

  await button(page, 'Preview quality').click();
  await page.getByRole('menuitemcheckbox', { name: /Smaller copies/ }).click();
  await expect.poll(() => stored(page, 'smallCopies', 'count')).toBe(0);
  consoleErrors.length = 0;
});

test('the preview can be made less sharp', async ({ page }) => {
  await watchPreview(page);
  await openVideoStudio(page, fixture('numbered.mp4'), ['numbered.mp4']);
  await settled(page);
  const width = () => page.getByTestId('preview').evaluate((canvas: HTMLCanvasElement) => canvas.width);
  const full = await width();
  await button(page, 'Preview quality').click();
  await page.getByRole('menuitemradio', { name: 'Half' }).click();
  await expect.poll(width).toBeLessThanOrEqual(full / 2 + 1);
  await seek(page, 'ArrowRight');
  await expect.poll(() => number(page)).toBe(30);
  await page.reload();
  await settled(page);
  expect(await width()).toBeLessThanOrEqual(full / 2 + 1);
});

test('a project can go back to an earlier version, and return', async ({ page }) => {
  await openAudioStudio(page, fixture('tone.mp3'), ['tone.mp3', 'tone.mp3']);
  // The next change comes an hour later, so the state before it is kept.
  await page.clock.setSystemTime(Date.now() + 3_600_000);
  await clips(page).first().locator('[data-clip-button]').click({ position: { x: 20, y: 40 } });
  await page.keyboard.press('Delete');
  await expect(clips(page)).toHaveCount(1);

  const restore = async () => {
    await page.goto('/projects');
    await button(page, 'Actions for Song').click();
    await page.getByRole('menuitem', { name: 'Earlier versions' }).click();
    await page.getByRole('dialog').getByRole('button', { name: /^Restore/ }).first().click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByRole('link', { name: 'Song' }).click();
    await expect(page.getByLabel('Project name')).toHaveValue('Song');
    await studio(page, 'Audio Studio');
  };
  await restore();
  await expect(clips(page)).toHaveCount(2);
  await restore();
  await expect(clips(page)).toHaveCount(1);
});
