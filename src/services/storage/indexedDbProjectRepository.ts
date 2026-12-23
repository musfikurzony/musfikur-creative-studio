import { parseProject, UnreadableProjectError } from '@/core/project/migrations';
import { projectSchema, toSummary, type Project } from '@/core/project/schema';
import type { StudioDatabase } from './database';
import { timelineDuration } from '@/core/timeline/timeline';
import { StorageError } from './errors';
import type { ProjectList, ProjectRepository } from './projectRepository';

const textField = (record: unknown, key: string): string => {
  const value = (record as Record<string, unknown> | null)?.[key];
  return typeof value === 'string' ? value : '';
};

type VersionReader = (savedAt: number) => Promise<unknown>;

/** A version is kept when this much time has passed, counted from the last one or from the last change. */
const VERSION_GAP = 10 * 60_000;
const MAX_VERSIONS = 30;
const versionsOf = (id: string) => IDBKeyRange.bound([id, -Infinity], [id, Infinity]);

export function createIndexedDbProjectRepository({ run }: StudioDatabase): ProjectRepository {
  /** `always` keeps the state before the change as a version, however new it is. */
  const update = (id: string, change: (project: Project, versions: VersionReader) => Project | Promise<Project>, always = false): Promise<Project> =>
    run(async (db) => {
      const tx = db.transaction(['projects', 'versions'], 'readwrite');
      const [projects, versions] = [tx.objectStore('projects'), tx.objectStore('versions')];
      try {
        const record = await projects.get(id);
        if (record === undefined) throw new StorageError('This project no longer exists on this device.');
        const before = parseProject(record);
        const changed = await change(before, async (savedAt) => versions.get([id, savedAt]));
        const now = Date.now();
        const after: Project = projectSchema.parse({ ...changed, id, revision: before.revision + 1, updatedAt: now });
        const kept = await versions.getAllKeys(versionsOf(id));
        const last = kept.at(-1)?.[1] ?? -Infinity;
        const isDue = now - before.updatedAt >= VERSION_GAP || before.updatedAt - last >= VERSION_GAP;
        if (before.clips.length > 0 && (always || isDue)) {
          // As it was stored, so that even a mistake in bringing it up to date could be undone.
          await versions.put(record, [id, before.updatedAt]);
          for (const key of kept.slice(0, Math.max(0, kept.length + 1 - MAX_VERSIONS))) await versions.delete(key);
        }
        await projects.put(after);
        await tx.done;
        return after;
      } catch (error) {
        tx.done.catch(() => undefined);
        try {
          tx.abort();
        } catch {
          // Already finished or aborted by the browser.
        }
        throw error;
      }
    });

  return {
    list: () =>
      run(async (db) => {
        const result: ProjectList = { projects: [], unreadable: [] };
        for (const record of await db.getAll('projects')) {
          try {
            result.projects.push(toSummary(parseProject(record)));
          } catch (error) {
            result.unreadable.push({
              id: textField(record, 'id'),
              name: textField(record, 'name') || 'Unnamed project',
              reason: error instanceof UnreadableProjectError ? error.reason : 'damaged',
            });
          }
        }
        return result;
      }),

    get: (id) =>
      run(async (db) => {
        const record = await db.get('projects', id);
        return record === undefined ? undefined : parseProject(record);
      }),

    add: (project) =>
      run(async (db) => {
        await db.add('projects', project);
      }),

    update: (id, change) => update(id, change),

    listVersions: (id) =>
      run(async (db) => {
        const [keys, records] = await Promise.all([db.getAllKeys('versions', versionsOf(id)), db.getAll('versions', versionsOf(id))]);
        return keys
          .flatMap(([, savedAt], index) => {
            try {
              const project = parseProject(records[index]);
              return [{ savedAt, clips: project.clips.length, duration: timelineDuration(project) }];
            } catch {
              return [];
            }
          })
          .reverse();
      }),

    restoreVersion: (id, savedAt) =>
      update(
        id,
        async (_, getVersion) => {
          const record = await getVersion(savedAt);
          if (record === undefined) throw new StorageError('This version is no longer there.');
          return parseProject(record);
        },
        true,
      ),

    remove: (id) =>
      run(async (db) => {
        const tx = db.transaction(['projects', 'versions'], 'readwrite');
        await Promise.all([tx.objectStore('projects').delete(id), tx.objectStore('versions').delete(versionsOf(id)), tx.done]);
      }),
  };
}
