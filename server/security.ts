const hex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

export const randomToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));

export const sha256 = async (text: string) => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))));

/** Takes equally long wherever the first difference is. */
export function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

/** An answer for the app that something was refused. */
export class Refusal extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

/** Counts a try and refuses when there were too many. In one statement, so that tries at the same moment all count. */
export async function countAttempt(db: D1Database, key: string, limit: number, minutes: number): Promise<void> {
  const now = Date.now();
  await db.prepare('DELETE FROM attempts WHERE expires_at < ?').bind(now).run();
  const row = await db
    .prepare('INSERT INTO attempts (key, count, expires_at) VALUES (?, 1, ?) ON CONFLICT (key) DO UPDATE SET count = count + 1 RETURNING count')
    .bind(key, now + minutes * 60_000)
    .first<{ count: number }>();
  if ((row?.count ?? 0) > limit) throw new Refusal(429, 'too-many-attempts');
}

/** What worked was not a guess. */
export const forgiveAttempt = (db: D1Database, key: string) => db.prepare('UPDATE attempts SET count = count - 1 WHERE key = ?').bind(key).run();
