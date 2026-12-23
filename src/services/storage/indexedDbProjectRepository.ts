import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { parseProject, UnreadableProjectError } from '@/core/project/migrations';
import { projectSchema, toSummary, type Project } from '@/core/project/schema';
import { StorageError, type ProjectList, type ProjectRepository } from './projectRepository';

/** Raise when adding object stores. This is separate from the project's own schemaVersion. */
const DB_VERSION = 1;

interface StudioDb extends DBSchema {
  // Stored values are unknown on purpose: they may come from an older version of the app.
  projects: { key: string; value: unknown };
}

function toStorageError(error: unknown): Error {
  if (error instanceof StorageError || error instanceof UnreadableProjectError) return error;
  const name = error instanceof Error ? error.name : '';
  if (name === 'QuotaExceededError') {
    return new StorageError('This browser is out of storage space. Free up some space and try again.', { cause: error });
  }
  return new StorageError(
    'This browser isn’t letting the app store data. Private windows and strict privacy settings can cause this.',
    { cause: error },
  );
}

const textField = (record: unknown, key: string): string => {
  const value = (record as Record<string, unknown> | null)?.[key];
  return typeof value === 'string' ? value : '';
};

export function createIndexedDbProjectRepository(dbName = 'musfikur-creative-studio'): ProjectRepository {
  let connection: Promise<IDBPDatabase<StudioDb>> | undefined;

  function connect(): Promise<IDBPDatabase<StudioDb>> {
    connection ??= openDB<StudioDb>(dbName, DB_VERSION, {
      upgrade(db) {
        db.createObjectStore('projects', { keyPath: 'id' });
      },
      // Another tab wants to upgrade: step aside and reconnect on next use.
      blocking(_current, _blocked, event) {
        (event.target as IDBDatabase).close();
        connection = undefined;
      },
      terminated() {
        connection = undefined;
      },
    }).catch((error: unknown) => {
      connection = undefined;
      throw error;
    });
    return connection;
  }

  async function run<T>(action: (db: IDBPDatabase<StudioDb>) => Promise<T>): Promise<T> {
    try {
      return await action(await connect());
    } catch (error) {
      throw toStorageError(error);
    }
  }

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

    update: (id, change) =>
      run(async (db) => {
        const tx = db.transaction('projects', 'readwrite');
        try {
          const record = await tx.store.get(id);
          if (record === undefined) throw new StorageError('This project no longer exists on this device.');
          const before = parseProject(record);
          const after: Project = projectSchema.parse({
            ...change(before),
            id,
            revision: before.revision + 1,
            updatedAt: Date.now(),
          });
          await tx.store.put(after);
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
      }),

    remove: (id) => run((db) => db.delete('projects', id)),
  };
}
