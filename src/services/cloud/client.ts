import * as z from 'zod';
import type { RemoteProject } from '@/core/cloud/plan';
import { cleanName, createRecoveryCode, passwordKey, recoveryKey } from './secrets';

const MESSAGES: Record<string, string> = {
  'wrong-password': 'The name or password is wrong.',
  'wrong-recovery': 'The name or recovery code is wrong.',
  'wrong-code': 'This sign-up code is wrong.',
  'signup-closed': 'New accounts can’t be created at the moment.',
  'signup-full': 'New accounts can’t be created at the moment.',
  'name-taken': 'This name is taken. Choose another one.',
  'too-many-attempts': 'Too many tries. Wait 15 minutes, then try again.',
  'signed-out': 'You’ve been signed out. Sign in again to go on syncing.',
  'too-large': 'This project is too large for cloud sync.',
  'account-full': 'Your account is full. Delete projects you no longer need.',
};

/** The cloud said no. The message can be shown as it is. */
export class CloudError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(MESSAGES[code] ?? 'Cloud sync isn’t working right now. Your projects are safe on this device.');
    this.name = 'CloudError';
    this.code = code;
  }
}

export class OfflineError extends Error {
  constructor(options?: ErrorOptions) {
    super('The cloud can’t be reached. Check your internet connection.', options);
    this.name = 'OfflineError';
  }
}

const userSchema = z.object({ user: z.object({ id: z.string(), name: z.string() }) });
export type CloudUser = z.infer<typeof userSchema>['user'];
const listSchema = z.object({ projects: z.array(z.object({ id: z.string(), version: z.number(), deleted: z.boolean() })) });
const projectSchema = z.object({ version: z.number(), data: z.string() });
const versionSchema = z.object({ version: z.number() });

async function call<T>(schema: z.ZodType<T>, method: string, path: string, body?: string, keepalive = false): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, { method, credentials: 'same-origin', keepalive, ...(body === undefined ? {} : { body }), signal: AbortSignal.timeout(60_000) });
  } catch (error) {
    throw new OfflineError({ cause: error });
  }
  const answer: unknown = await response.json().catch(() => undefined);
  if (!response.ok) throw new CloudError(String((answer as { error?: unknown } | undefined)?.error ?? 'server-error'));
  const result = schema.safeParse(answer);
  // For example a web page, where this copy of the app runs without its cloud part.
  if (!result.success) throw new CloudError('unavailable');
  return result.data;
}

const post = <T>(schema: z.ZodType<T>, path: string, body: object = {}) => call(schema, 'POST', path, JSON.stringify(body));

/** What syncing needs from the cloud. */
export interface CloudProjects {
  list(): Promise<RemoteProject[]>;
  get(id: string): Promise<{ version: number; data: string }>;
  /** `base` is the version this builds on, 0 for a new project. Returns the new version. */
  put(id: string, base: number, data: string): Promise<number>;
  remove(id: string, base: number): Promise<void>;
}

export const cloudProjects: CloudProjects = {
  list: async () => (await call(listSchema, 'GET', '/projects')).projects,
  get: (id) => call(projectSchema, 'GET', `/projects/${id}`),
  put: async (id, base, data) => (await call(versionSchema, 'PUT', `/projects/${id}?base=${base}`, data)).version,
  remove: async (id, base) => void (await call(versionSchema, 'DELETE', `/projects/${id}?base=${base}`)),
};

export const cloudAccount = {
  async signUp(name: string, password: string, code: string): Promise<{ user: CloudUser; recoveryCode: string }> {
    const recoveryCode = createRecoveryCode();
    const [key, recovery] = await Promise.all([passwordKey(name, password), recoveryKey(name, recoveryCode)]);
    return { ...(await post(userSchema, '/signup', { name: cleanName(name), key, recovery, code })), recoveryCode };
  },
  signIn: async (name: string, password: string): Promise<CloudUser> =>
    (await post(userSchema, '/signin', { name: cleanName(name), key: await passwordKey(name, password) })).user,
  async recover(name: string, code: string, password: string): Promise<{ user: CloudUser; recoveryCode: string }> {
    const recoveryCode = createRecoveryCode();
    const [recovery, newKey, newRecovery] = await Promise.all([recoveryKey(name, code), passwordKey(name, password), recoveryKey(name, recoveryCode)]);
    return { ...(await post(userSchema, '/recover', { name: cleanName(name), recovery, newKey, newRecovery })), recoveryCode };
  },
  // Finishes even when the page is closed right after the click.
  signOut: async () => void (await call(z.object({}), 'POST', '/signout', '{}', true)),
  deleteAccount: async (name: string, password: string) => void (await post(z.object({}), '/delete-account', { key: await passwordKey(name, password) })),
};
