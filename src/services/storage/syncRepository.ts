import type { SyncRecord } from '@/core/cloud/plan';
import type { Project } from '@/core/project/schema';
import type { StudioDatabase } from './database';

export interface SyncState {
  /** The revision of every project on this device, including ones that cannot be opened. */
  revisions: Map<string, number>;
  records: SyncRecord[];
}

/** What syncing needs from the database. Everything that belongs together happens in one transaction. */
export interface SyncRepository {
  getState(): Promise<SyncState>;
  saveRecord(record: SyncRecord): Promise<void>;
  /** Treats a project as if it had never been synced. */
  forget(id: string): Promise<void>;
  /** Forgets everything about one account, or about all others. */
  forgetAccounts(which: (userId: string) => boolean): Promise<void>;
  /** Stores what came from the account. Does nothing and returns false if the project has changed here in the meantime. */
  replace(project: Project, expectedRevision: number | undefined, userId: string, version: number): Promise<boolean>;
  /** Adds the other side of a conflict as a project of its own, and marks the conflict as settled. */
  keepBoth(copy: Project, record: SyncRecord): Promise<void>;
  /** Returns false if the project has changed here in the meantime. */
  remove(id: string, expectedRevision: number): Promise<boolean>;
}

const revisionOf = (record: unknown): number => {
  const revision = (record as { revision?: unknown } | undefined)?.revision;
  return typeof revision === 'number' ? revision : 0;
};

export function createSyncRepository({ run }: StudioDatabase): SyncRepository {
  return {
    getState: () =>
      run(async (db) => {
        const tx = db.transaction(['projects', 'cloudSync']);
        const [ids, projects, records] = await Promise.all([
          tx.objectStore('projects').getAllKeys(),
          tx.objectStore('projects').getAll(),
          tx.objectStore('cloudSync').getAll(),
        ]);
        return { revisions: new Map(ids.map((id, index) => [id, revisionOf(projects[index])])), records };
      }),

    saveRecord: (record) =>
      run(async (db) => {
        await db.put('cloudSync', record);
      }),

    forget: (id) => run((db) => db.delete('cloudSync', id)),

    forgetAccounts: (which) =>
      run(async (db) => {
        const tx = db.transaction('cloudSync', 'readwrite');
        for (const { id, userId } of await tx.store.getAll()) if (which(userId)) await tx.store.delete(id);
        await tx.done;
      }),

    replace: (project, expectedRevision, userId, version) =>
      run(async (db) => {
        const tx = db.transaction(['projects', 'versions', 'cloudSync'], 'readwrite');
        const projects = tx.objectStore('projects');
        const before = await projects.get(project.id);
        const isAsExpected = before === undefined ? expectedRevision === undefined : revisionOf(before) === expectedRevision;
        if (isAsExpected) {
          const { updatedAt, clips } = (before ?? {}) as { updatedAt?: unknown; clips?: unknown };
          // What was here stays under Earlier versions.
          if (typeof updatedAt === 'number' && Array.isArray(clips) && clips.length > 0) {
            await tx.objectStore('versions').put(before, [project.id, updatedAt]);
          }
          const revision = (expectedRevision ?? 0) + 1;
          await projects.put({ ...project, revision });
          await tx.objectStore('cloudSync').put({ id: project.id, userId, version, revision });
        }
        await tx.done;
        return isAsExpected;
      }),

    keepBoth: (copy, record) =>
      run(async (db) => {
        const tx = db.transaction(['projects', 'cloudSync'], 'readwrite');
        await Promise.all([tx.objectStore('projects').add(copy), tx.objectStore('cloudSync').put(record), tx.done]);
      }),

    remove: (id, expectedRevision) =>
      run(async (db) => {
        const tx = db.transaction(['projects', 'versions', 'cloudSync'], 'readwrite');
        const isAsExpected = revisionOf(await tx.objectStore('projects').get(id)) === expectedRevision;
        if (isAsExpected) {
          await tx.objectStore('projects').delete(id);
          await tx.objectStore('versions').delete(IDBKeyRange.bound([id, -Infinity], [id, Infinity]));
          await tx.objectStore('cloudSync').delete(id);
        }
        await tx.done;
        return isAsExpected;
      }),
  };
}
