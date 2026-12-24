// @vitest-environment node
import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import { handleApi, MAX_PROJECT_SIZE, type Env } from './api';

// The same database engine as online, without a network.
let platform: Awaited<ReturnType<typeof getPlatformProxy<Env>>>;
let env: Env;
beforeAll(async () => {
  platform = await getPlatformProxy<Env>({ persist: false });
  env = { DB: platform.env.DB, SIGNUP_CODE: 'let-me-in' };
  const sql = (await readFile('migrations/0001_cloud_sync.sql', 'utf8')).replace(/^--.*$/gm, '');
  for (const statement of sql.split(';').filter((part) => part.trim())) await env.DB.prepare(statement).run();
}, 30_000);
afterAll(() => platform.dispose());
beforeEach(async () => {
  for (const table of ['attempts', 'projects', 'sessions', 'users']) await env.DB.prepare(`DELETE FROM ${table}`).run();
});

const ORIGIN = 'https://studio.example';
const [KEY, OTHER_KEY, RECOVERY] = ['a', 'b', 'c'].map((letter) => letter.repeat(64)) as [string, string, string];

class Device {
  cookie = '';
  async call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const response = await handleApi(
      new Request(`${ORIGIN}/api${path}`, {
        method,
        headers: { Cookie: this.cookie, ...(method === 'GET' ? {} : { Origin: ORIGIN }), ...headers },
        ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
      }),
      env,
    );
    const cookie = response.headers.get('Set-Cookie');
    if (cookie) this.cookie = cookie.split(';')[0] ?? '';
    return { status: response.status, cookie, body: (await response.json()) as Record<string, unknown> };
  }
}

const signUp = async (name = 'rahim', device = new Device()) => {
  expect((await device.call('POST', '/signup', { name, key: KEY, recovery: RECOVERY, code: 'let-me-in' })).status).toBe(201);
  return device;
};

describe('accounts', () => {
  it('are created only with the code, once for each name', async () => {
    const wanted = { name: 'rahim', key: KEY, recovery: RECOVERY };
    expect(await new Device().call('POST', '/signup', { ...wanted, code: 'guess' })).toMatchObject({ status: 403, body: { error: 'wrong-code' } });
    await signUp();
    expect(await new Device().call('POST', '/signup', { ...wanted, code: 'let-me-in' })).toMatchObject({ status: 409, body: { error: 'name-taken' } });
    const closed = await handleApi(
      new Request(`${ORIGIN}/api/signup`, { method: 'POST', headers: { Origin: ORIGIN }, body: JSON.stringify({ ...wanted, name: 'karim', code: '' }) }),
      { DB: env.DB },
    );
    expect(await closed.json()).toEqual({ error: 'signup-closed' });
  });

  it('give a cookie that scripts and other sites cannot use, and store no secret as it is', async () => {
    const { cookie } = await new Device().call('POST', '/signup', { name: 'rahim', key: KEY, recovery: RECOVERY, code: 'let-me-in' });
    expect(cookie).toMatch(/^__Host-session=[0-9a-f]{64}; Path=\/; Max-Age=\d+; HttpOnly; Secure; SameSite=Strict$/);
    const stored = JSON.stringify([await env.DB.prepare('SELECT * FROM users').all(), await env.DB.prepare('SELECT * FROM sessions').all()]);
    for (const secret of [KEY, RECOVERY, cookie?.slice(15, 79) ?? '']) expect(stored).not.toContain(secret);
  });

  it('can be signed in to and out of', async () => {
    await signUp();
    const phone = new Device();
    expect((await phone.call('GET', '/projects')).status).toBe(401);
    expect((await phone.call('POST', '/signin', { name: 'rahim', key: OTHER_KEY })).body).toEqual({ error: 'wrong-password' });
    expect((await phone.call('POST', '/signin', { name: 'nobody', key: KEY })).body).toEqual({ error: 'wrong-password' });
    expect((await phone.call('POST', '/signin', { name: 'rahim', key: KEY })).status).toBe(200);
    const before = phone.cookie;
    expect((await phone.call('GET', '/projects')).status).toBe(200);
    await phone.call('POST', '/signout');
    phone.cookie = before;
    expect((await phone.call('GET', '/projects')).status).toBe(401);
  });

  it('refuse after too many wrong passwords, even the right one', async () => {
    await signUp();
    const guesser = new Device();
    const tries = await Promise.all(Array.from({ length: 14 }, () => guesser.call('POST', '/signin', { name: 'rahim', key: OTHER_KEY })));
    expect(tries.filter(({ status }) => status === 429)).toHaveLength(4);
    expect((await guesser.call('POST', '/signin', { name: 'rahim', key: KEY })).status).toBe(429);
    // The owner, who comes from another address, is not locked out.
    expect((await new Device().call('POST', '/signin', { name: 'rahim', key: KEY }, { 'CF-Connecting-IP': '192.0.2.7' })).status).toBe(200);
  });

  it('do not count what worked as a guess', async () => {
    await signUp();
    for (let i = 0; i < 12; i++) expect((await new Device().call('POST', '/signin', { name: 'rahim', key: KEY })).status).toBe(200);
  });

  it('get a new password with the recovery code, which works once', async () => {
    const laptop = await signUp();
    const request = { name: 'rahim', recovery: RECOVERY, newKey: OTHER_KEY, newRecovery: 'd'.repeat(64) };
    expect((await new Device().call('POST', '/recover', { ...request, recovery: KEY })).status).toBe(403);
    const phone = new Device();
    expect((await phone.call('POST', '/recover', request)).status).toBe(200);
    expect((await phone.call('GET', '/projects')).status).toBe(200);
    expect((await laptop.call('GET', '/projects')).status).toBe(401);
    expect((await new Device().call('POST', '/recover', request)).status).toBe(403);
    expect((await new Device().call('POST', '/signin', { name: 'rahim', key: KEY })).status).toBe(403);
    expect((await new Device().call('POST', '/signin', { name: 'rahim', key: OTHER_KEY })).status).toBe(200);
  });

  it('can be deleted with everything in them', async () => {
    const device = await signUp();
    await device.call('PUT', '/projects/p1?base=0', 'H4sI1');
    expect((await device.call('POST', '/delete-account', { key: OTHER_KEY })).status).toBe(403);
    expect((await device.call('POST', '/delete-account', { key: KEY })).status).toBe(200);
    for (const table of ['users', 'sessions', 'projects']) expect((await env.DB.prepare(`SELECT * FROM ${table}`).all()).results).toEqual([]);
  });
});

describe('projects', () => {
  it('only change from the newest version', async () => {
    const device = await signUp();
    expect((await device.call('PUT', '/projects/p1?base=0', 'H4sIone')).body).toEqual({ version: 1 });
    expect((await device.call('PUT', '/projects/p1?base=0', 'H4sIagain')).status).toBe(409);
    expect((await device.call('PUT', '/projects/p1?base=1', 'H4sItwo')).body).toEqual({ version: 2 });
    expect((await device.call('PUT', '/projects/p1?base=1', 'H4sIlate')).status).toBe(409);
    expect((await device.call('DELETE', '/projects/p1?base=1')).status).toBe(409);
    expect((await device.call('GET', '/projects/p1')).body).toEqual({ version: 2, data: 'H4sItwo' });
  });

  it('stay in the list when deleted, without their data, and can come back', async () => {
    const device = await signUp();
    await device.call('PUT', '/projects/p1?base=0', 'H4sIone');
    expect((await device.call('DELETE', '/projects/p1?base=1')).body).toEqual({ version: 2 });
    expect((await device.call('GET', '/projects')).body).toEqual({ projects: [{ id: 'p1', version: 2, deleted: true }] });
    expect((await device.call('GET', '/projects/p1')).status).toBe(404);
    expect((await device.call('PUT', '/projects/p1?base=2', 'H4sIback')).body).toEqual({ version: 3 });
  });

  it('belong to one account', async () => {
    const rahim = await signUp('rahim');
    const karim = await signUp('karim');
    await rahim.call('PUT', '/projects/p1?base=0', 'H4sIsecret');
    expect((await karim.call('GET', '/projects')).body).toEqual({ projects: [] });
    expect((await karim.call('GET', '/projects/p1')).status).toBe(404);
    expect((await karim.call('DELETE', '/projects/p1?base=1')).status).toBe(409);
    // The same ID in another account is another project.
    expect((await karim.call('PUT', '/projects/p1?base=0', 'H4sImine')).body).toEqual({ version: 1 });
    expect((await rahim.call('GET', '/projects/p1')).body).toMatchObject({ data: 'H4sIsecret' });
  });

  it('refuse what is too large or not a project', async () => {
    const device = await signUp();
    expect((await device.call('PUT', '/projects/p1?base=0', 'H4sI' + 'x'.repeat(MAX_PROJECT_SIZE))).status).toBe(413);
    expect((await device.call('PUT', '/projects/p1?base=0', '<script>')).status).toBe(400);
    expect((await device.call('PUT', '/projects/p1', 'H4sI')).status).toBe(400);
    expect((await device.call('PUT', "/projects/a'b?base=0", 'H4sI')).status).toBe(400);
  });

  it('cannot be changed by another website', async () => {
    const device = await signUp();
    expect((await device.call('PUT', '/projects/p1?base=0', 'H4sI', { Origin: 'https://evil.example' })).status).toBe(403);
    expect((await device.call('POST', '/signout', undefined, { Origin: '' })).status).toBe(403);
  });
});
