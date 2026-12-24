import { expect, type Browser, type Page } from '@playwright/test';
import { clips } from './studio';
import { createProject, fixture, noSidewaysScroll, test } from './test';

// The code of the local server, see "preview" in package.json. For a deployed site it has to be given.
const deployed = Boolean(process.env.E2E_BASE_URL?.startsWith('https'));
const signUpCode = process.env.E2E_SIGNUP_CODE ?? (deployed ? undefined : 'local-test');
const PASSWORD = 'correct horse battery';

test.skip(!signUpCode, 'E2E_SIGNUP_CODE is not set');

const newName = () => `test-${Math.random().toString(36).slice(2, 12)}`;

async function fill(page: Page, form: string, values: Record<string, string>, submit = form) {
  await page.goto('/account');
  await page.getByRole('group', { name: 'What to do' }).getByRole('button', { name: form }).click();
  for (const [label, value] of Object.entries(values)) await page.getByLabel(label, { exact: true }).fill(value);
  await page.locator('form').getByRole('button', { name: submit, exact: true }).click();
}
const status = (page: Page) => page.getByRole('region', { name: 'Sync status' });

async function signUp(page: Page, name: string) {
  await fill(page, 'Create account', { Name: name, Password: PASSWORD, 'Sign-up code, from the owner of this app': signUpCode! });
  const code = (await page.getByTestId('recovery-code').textContent())!.trim();
  await expect(page.getByRole('button', { name: 'Continue' })).toBeDisabled();
  await page.getByLabel('I’ve kept the code in a safe place').check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(status(page)).toContainText('Up to date');
  return code;
}

async function sync(page: Page) {
  await page.goto('/account');
  await expect(status(page)).toContainText('Up to date');
  await status(page).getByRole('button', { name: 'Sync now' }).click();
  await expect(status(page)).toContainText('Up to date');
}

async function deleteAccount(page: Page, password = PASSWORD) {
  await page.goto('/account');
  await page.getByRole('button', { name: 'Delete account' }).click();
  const dialog = page.getByRole('alertdialog');
  await dialog.getByLabel('Password', { exact: true }).fill(password);
  await dialog.getByRole('button', { name: 'Delete account' }).click();
  await expect(dialog).toBeHidden();
}

const otherDevice = async (browser: Browser, baseURL: string | undefined) => (await browser.newContext(baseURL ? { baseURL } : {})).newPage();

test('a project goes to another device, finds its file there and comes back changed', async ({ page, browser, baseURL }) => {
  const name = newName();
  await createProject(page, 'Song');
  await page.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name: 'Audio Studio' }).click();
  await page.getByTestId('audio-picker').setInputFiles(fixture('tone.mp3'));
  await page.getByRole('button', { name: 'Add tone.mp3 to timeline' }).click();
  await expect(clips(page)).toHaveCount(1);
  await signUp(page, name);
  await noSidewaysScroll(page);

  const other = await otherDevice(browser, baseURL);
  await fill(other, 'Sign in', { Name: name, Password: PASSWORD });
  await expect(status(other)).toContainText('Up to date');
  await other.goto('/projects');
  await other.getByRole('link', { name: 'Song' }).click();
  await expect(other.getByLabel('Project name')).toHaveValue('Song');
  await other.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name: 'Audio Studio' }).click();
  await expect(clips(other)).toHaveCount(1);
  const missing = other.getByRole('note', { name: 'Files that are not on this device' });
  await expect(missing).toContainText('tone.mp3');
  await other.getByTestId('audio-picker').setInputFiles(fixture('tone.mp3'));
  await expect(missing).toHaveCount(0);
  // The same file, not a second one.
  const add = other.getByRole('button', { name: 'Add tone.mp3 to timeline' });
  await expect(add).toHaveCount(1);
  await add.click();
  await expect(clips(other)).toHaveCount(2);
  await sync(other);

  await sync(page);
  await page.goto('/projects');
  await page.getByRole('link', { name: 'Song' }).click();
  await expect(clips(page)).toHaveCount(2);
  await expect(page.getByRole('note', { name: 'Files that are not on this device' })).toHaveCount(0);
  await deleteAccount(page);
  // The other device hears that the account is gone, and keeps its projects.
  await other.goto('/account');
  await expect(other.getByText('You’ve been signed out.')).toBeVisible();
  await other.goto('/projects');
  await expect(other.getByRole('link', { name: 'Song' })).toBeVisible();
  await other.context().close();
});

test('an open project follows changes by itself, and changes in two places are both kept', async ({ page, browser, baseURL }) => {
  const name = newName();
  await createProject(page, 'Film');
  const address = page.url();
  await signUp(page, name);
  const other = await otherDevice(browser, baseURL);
  await fill(other, 'Sign in', { Name: name, Password: PASSWORD });
  await expect(status(other)).toContainText('Up to date');

  await page.goto(address);
  const title = page.getByLabel('Project name');
  await expect(title).toHaveValue('Film');
  await other.goto(address);
  // Sent without being asked to.
  const sent = other.waitForResponse((response) => response.request().method() === 'PUT' && response.ok());
  await other.getByLabel('Project name').fill('Better film');
  await other.getByLabel('Project name').press('Enter');
  await sent;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(title).toHaveValue('Better film');

  await other.context().setOffline(true);
  await other.getByLabel('Project name').fill('Other film');
  await other.getByLabel('Project name').press('Enter');
  await expect(other.getByText('Saved on this device').or(other.getByLabel('Saved on this device'))).toBeAttached();
  await title.fill('My film');
  await title.press('Enter');
  await sync(page);
  await other.context().setOffline(false);
  await sync(other);
  await other.goto('/projects');
  await expect(other.getByRole('link', { name: 'Other film', exact: true })).toBeVisible();
  await expect(other.getByRole('link', { name: 'My film (other device)' })).toBeVisible();

  // Deleting reaches the other device too.
  await other.getByRole('button', { name: 'Actions for My film (other device)' }).click();
  await other.getByRole('menuitem', { name: 'Delete' }).click();
  await expect(other.getByRole('alertdialog')).toContainText('from all your devices');
  await other.getByRole('button', { name: 'Delete project' }).click();
  await expect(other.getByRole('alertdialog')).toBeHidden();
  await sync(other);
  await sync(page);
  await page.goto('/projects');
  await expect(page.getByRole('link', { name: 'Other film' })).toBeVisible();
  await expect(page.getByRole('link', { name: /other device/ })).toHaveCount(0);
  await other.context().close();
  await deleteAccount(page);
});

test('a forgotten password is replaced with the recovery code', async ({ page, consoleErrors }) => {
  const name = newName();
  const code = await signUp(page, name);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('group', { name: 'What to do' })).toBeVisible();
  await fill(page, 'Sign in', { Name: name, Password: 'not the password' });
  await expect(page.getByRole('alert')).toHaveText('The name or password is wrong.');
  await fill(page, 'Forgot password', { Name: name, 'Recovery code': code.toLowerCase(), 'New password': 'another password' }, 'Set new password');
  await expect(page.getByTestId('recovery-code')).not.toHaveText(code);
  await deleteAccount(page, 'another password');
  await fill(page, 'Create account', { Name: name, Password: 'short', 'Sign-up code, from the owner of this app': 'wrong' });
  await expect(page.getByText('Use at least 10 characters.')).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.locator('form').getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('alert')).toHaveText('This sign-up code is wrong.');
  // The browser itself logs refused requests.
  expect(consoleErrors.splice(0).filter((text) => !text.includes('status of 403'))).toEqual([]);
});

test('signing out works even when the page is left at once', async ({ page, consoleErrors }) => {
  const name = newName();
  await signUp(page, name);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.goto('/');
  await expect.poll(() => page.evaluate(async () => (await fetch('/api/projects')).status)).toBe(401);
  await fill(page, 'Sign in', { Name: name, Password: PASSWORD });
  await expect(status(page)).toContainText('Up to date');
  await deleteAccount(page);
  // The browser itself logs refused requests.
  expect(consoleErrors.splice(0).filter((text) => !text.includes('status of 401'))).toEqual([]);
});

test('without an account the app never contacts the cloud', async ({ page }) => {
  const calls: string[] = [];
  page.on('request', (request) => request.url().includes('/api/') && calls.push(request.url()));
  await createProject(page, 'Quiet');
  await page.goto('/projects');
  await expect(page.getByRole('link', { name: 'Quiet' })).toBeVisible();
  await page.goto('/account');
  await expect(page.getByRole('heading', { name: 'Cloud sync' })).toBeVisible();
  expect(calls).toEqual([]);
});
