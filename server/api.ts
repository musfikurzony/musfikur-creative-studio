import * as z from 'zod';
import { countAttempt, forgiveAttempt, randomToken, Refusal, sameText, sha256 } from './security';

export interface Env {
  DB: D1Database;
  /** Needed to create an account. Without it nobody can. Set with `wrangler pages secret put SIGNUP_CODE`. */
  SIGNUP_CODE?: string;
}

const SESSION_DAYS = 90;
const COOKIE = '__Host-session';
const MAX_USERS = 100;
const MAX_PROJECTS = 300;
/** Characters of compressed data. A row in D1 can have 2 MB. */
export const MAX_PROJECT_SIZE = 1_400_000;
const MAX_ACCOUNT_SIZE = 40_000_000;

const name = z.string().regex(/^[a-z0-9][a-z0-9._-]{2,29}$/);
/** Made from the password in the browser. The password itself never comes here. */
const key = z.string().regex(/^[0-9a-f]{64}$/);
const signUpBody = z.object({ name, key, recovery: key, code: z.string().max(200) });
const signInBody = z.object({ name, key });
const recoverBody = z.object({ name, recovery: key, newKey: key, newRecovery: key });
const deleteBody = z.object({ key });
const projectId = z.string().regex(/^[\w-]{1,64}$/);
const version = z.coerce.number().int().nonnegative();

interface UserRow {
  id: string;
  name: string;
  salt: string;
  key_hash: string;
  recovery_hash: string;
}

const HEADERS = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const answer = (body: unknown, headers: Record<string, string> = {}, status = 200) =>
  Response.json(body, { status, headers: { ...HEADERS, ...headers } });

async function readBody<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  if (Number(request.headers.get('Content-Length') ?? 0) > 4096) throw new Refusal(413, 'too-large');
  const result = schema.safeParse(await request.json().catch(() => undefined));
  if (!result.success) throw new Refusal(400, 'bad-request');
  return result.data;
}

const cookie = (token: string, seconds: number) => ({
  'Set-Cookie': `${COOKIE}=${token}; Path=/; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Strict`,
});

const tokenOf = (request: Request) => new RegExp(`(?:^|; )${COOKIE}=([0-9a-f]{64})(?:;|$)`).exec(request.headers.get('Cookie') ?? '')?.[1];

async function startSession(db: D1Database, user: { id: string; name: string }, status = 200): Promise<Response> {
  const token = randomToken();
  const now = Date.now();
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now),
    db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').bind(await sha256(token), user.id, now + SESSION_DAYS * 86_400_000),
  ]);
  return answer({ user: { id: user.id, name: user.name } }, cookie(token, SESSION_DAYS * 86_400), status);
}

async function signedIn(request: Request, db: D1Database): Promise<UserRow> {
  const token = tokenOf(request);
  const user = token
    ? await db
        .prepare('SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id WHERE token_hash = ? AND expires_at > ?')
        .bind(await sha256(token), Date.now())
        .first<UserRow>()
    : null;
  if (!user) throw new Refusal(401, 'signed-out');
  return user;
}

const hashKey = (salt: string, value: string) => sha256(`${salt}:${value}`);

/** Runs a check that someone could be guessing at. Counts for the address they come from, and for the account from there. */
async function guarded<T>(request: Request, db: D1Database, account: string, check: () => Promise<T>): Promise<T> {
  const address = await sha256(`address:${request.headers.get('CF-Connecting-IP') ?? 'local'}`);
  const keys = [[`from:${address}`, 40], [`from:${address}:${account}`, 10]] as const;
  for (const [entry, limit] of keys) await countAttempt(db, entry, limit, 15);
  const result = await check();
  for (const [entry] of keys) await forgiveAttempt(db, entry);
  return result;
}

const findUser = (db: D1Database, userName: string) => db.prepare('SELECT * FROM users WHERE name = ?').bind(userName).first<UserRow>();

const routes: Record<string, (request: Request, env: Env) => Promise<Response>> = {
  async 'POST /signup'(request, { DB, SIGNUP_CODE }) {
    const body = await readBody(request, signUpBody);
    await guarded(request, DB, 'signup', async () => {
      if (!SIGNUP_CODE) throw new Refusal(403, 'signup-closed');
      if (!sameText(await sha256(body.code.trim()), await sha256(SIGNUP_CODE.trim()))) throw new Refusal(403, 'wrong-code');
    });
    const salt = randomToken();
    const user = { id: crypto.randomUUID(), name: body.name };
    const { meta } = await DB.prepare(
      'INSERT INTO users (id, name, salt, key_hash, recovery_hash, created_at) SELECT ?, ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM users) < ? ON CONFLICT DO NOTHING',
    )
      .bind(user.id, user.name, salt, await hashKey(salt, body.key), await hashKey(salt, body.recovery), Date.now(), MAX_USERS)
      .run();
    if (meta.changes === 0) throw (await findUser(DB, body.name)) ? new Refusal(409, 'name-taken') : new Refusal(403, 'signup-full');
    return startSession(DB, user, 201);
  },

  async 'POST /signin'(request, { DB }) {
    const body = await readBody(request, signInBody);
    const user = await guarded(request, DB, body.name, async () => {
      const found = await findUser(DB, body.name);
      // Does the same work for a name that does not exist.
      const isRight = sameText(await hashKey(found?.salt ?? '', body.key), found?.key_hash ?? '');
      if (!found || !isRight) throw new Refusal(403, 'wrong-password');
      return found;
    });
    return startSession(DB, user);
  },

  /** A new password, and with it a new recovery code. Signs out everywhere. */
  async 'POST /recover'(request, { DB }) {
    const body = await readBody(request, recoverBody);
    const user = await guarded(request, DB, body.name, async () => {
      const found = await findUser(DB, body.name);
      const isRight = sameText(await hashKey(found?.salt ?? '', body.recovery), found?.recovery_hash ?? '');
      if (!found || !isRight) throw new Refusal(403, 'wrong-recovery');
      return found;
    });
    const salt = randomToken();
    await DB.batch([
      DB.prepare('UPDATE users SET salt = ?, key_hash = ?, recovery_hash = ? WHERE id = ?').bind(salt, await hashKey(salt, body.newKey), await hashKey(salt, body.newRecovery), user.id),
      DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id),
    ]);
    return startSession(DB, user);
  },

  async 'POST /signout'(request, { DB }) {
    const token = tokenOf(request);
    if (token) await DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
    return answer({}, cookie('', 0));
  },

  async 'POST /delete-account'(request, { DB }) {
    const user = await signedIn(request, DB);
    const body = await readBody(request, deleteBody);
    await guarded(request, DB, user.name, async () => {
      if (!sameText(await hashKey(user.salt, body.key), user.key_hash)) throw new Refusal(403, 'wrong-password');
    });
    await DB.batch([
      DB.prepare('DELETE FROM projects WHERE user_id = ?').bind(user.id),
      DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id),
      DB.prepare('DELETE FROM users WHERE id = ?').bind(user.id),
    ]);
    return answer({}, cookie('', 0));
  },

  async 'GET /projects'(request, { DB }) {
    const user = await signedIn(request, DB);
    const { results } = await DB.prepare('SELECT id, version, data IS NULL AS deleted FROM projects WHERE user_id = ?')
      .bind(user.id)
      .all<{ id: string; version: number; deleted: number }>();
    return answer({ projects: results.map((row) => ({ ...row, deleted: row.deleted === 1 })) });
  },
};

/** Every change names the version it builds on. If that is no longer the newest one, nothing happens. */
async function projectRoute(request: Request, { DB }: Env, rawId: string, rawBase: string | null): Promise<Response> {
  const user = await signedIn(request, DB);
  const id = projectId.safeParse(rawId);
  if (!id.success) throw new Refusal(400, 'bad-request');

  if (request.method === 'GET') {
    const row = await DB.prepare('SELECT version, data FROM projects WHERE user_id = ? AND id = ? AND data IS NOT NULL')
      .bind(user.id, id.data)
      .first<{ version: number; data: string }>();
    if (!row) throw new Refusal(404, 'not-found');
    return answer(row);
  }

  const base = version.safeParse(rawBase ?? undefined);
  if (!base.success) throw new Refusal(400, 'bad-request');
  const now = Date.now();
  let changes: number;
  if (request.method === 'DELETE') {
    ({ changes } = (
      await DB.prepare('UPDATE projects SET data = NULL, version = version + 1, updated_at = ? WHERE user_id = ? AND id = ? AND version = ?')
        .bind(now, user.id, id.data, base.data)
        .run()
    ).meta);
  } else if (request.method === 'PUT') {
    if (Number(request.headers.get('Content-Length') ?? 0) > MAX_PROJECT_SIZE) throw new Refusal(413, 'too-large');
    const data = await request.text();
    if (data.length > MAX_PROJECT_SIZE) throw new Refusal(413, 'too-large');
    // How compressed data begins.
    if (!data.startsWith('H4sI')) throw new Refusal(400, 'bad-request');
    const used = await DB.prepare('SELECT COUNT(*) AS count, COALESCE(SUM(LENGTH(data)), 0) AS size FROM projects WHERE user_id = ? AND id != ?')
      .bind(user.id, id.data)
      .first<{ count: number; size: number }>();
    if (used && (used.count >= MAX_PROJECTS || used.size + data.length > MAX_ACCOUNT_SIZE)) throw new Refusal(413, 'account-full');
    const statement =
      base.data === 0
        ? DB.prepare('INSERT INTO projects (data, updated_at, user_id, id, version) VALUES (?, ?, ?, ?, 1) ON CONFLICT DO NOTHING').bind(data, now, user.id, id.data)
        : DB.prepare('UPDATE projects SET data = ?, updated_at = ?, version = version + 1 WHERE user_id = ? AND id = ? AND version = ?').bind(data, now, user.id, id.data, base.data);
    ({ changes } = (await statement.run()).meta);
  } else throw new Refusal(405, 'not-allowed');

  if (changes === 0) throw new Refusal(409, 'changed-elsewhere');
  return answer({ version: base.data + 1 });
}

export async function handleApi(request: Request, env: Env): Promise<Response> {
  try {
    const url = new URL(request.url);
    // Other websites cannot act for someone who is signed in here.
    if (request.method !== 'GET' && request.headers.get('Origin') !== url.origin) throw new Refusal(403, 'wrong-origin');
    const path = url.pathname.replace(/^\/api/, '');
    const project = /^\/projects\/([^/]+)$/.exec(path)?.[1];
    if (project) return await projectRoute(request, env, project, url.searchParams.get('base'));
    const route = routes[`${request.method} ${path}`];
    if (!route) throw new Refusal(404, 'not-found');
    return await route(request, env);
  } catch (error) {
    if (error instanceof Refusal) return answer({ error: error.code }, {}, error.status);
    console.error(error);
    return answer({ error: 'server-error' }, {}, 500);
  }
}
