import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { SyncRecord } from '@/core/cloud/plan';
import { toStorageError } from './errors';

/** Raise when adding object stores. This is separate from the project's own schemaVersion. */
const DB_VERSION = 5;

// Metadata is typed as unknown on purpose: it may come from an older version of the app.
interface StudioSchema extends DBSchema {
  projects: { key: string; value: unknown };
  media: { key: string; value: unknown };
  /** Original files, exactly as imported. Kept apart so that lists never load them. */
  mediaFiles: { key: string; value: Blob };
  thumbnails: { key: string; value: Blob };
  /** Can be worked out again from the file, so losing one is harmless. */
  waveforms: { key: string; value: unknown };
  /** Smaller videos for the preview. They can be made again too. */
  smallCopies: { key: string; value: Blob };
  /** Projects as they were before, by project and time. */
  versions: { key: [projectId: string, savedAt: number]; value: unknown };
  /** What the cloud knows about each project. Empty for people without an account. */
  cloudSync: { key: string; value: SyncRecord };
}

export interface StudioDatabase {
  /** Runs an action with an open connection. Failures become messages a person can understand. */
  run<T>(action: (db: IDBPDatabase<StudioSchema>) => Promise<T>): Promise<T>;
}

export function createDatabase(name = 'musfikur-creative-studio'): StudioDatabase {
  let connection: Promise<IDBPDatabase<StudioSchema>> | undefined;

  function connect(): Promise<IDBPDatabase<StudioSchema>> {
    connection ??= openDB<StudioSchema>(name, DB_VERSION, {
      // Each step runs only for people coming from an older version. Never edit a step that has shipped.
      upgrade(db, oldVersion) {
        if (oldVersion < 1) db.createObjectStore('projects', { keyPath: 'id' });
        if (oldVersion < 2) {
          db.createObjectStore('media', { keyPath: 'id' });
          db.createObjectStore('mediaFiles');
          db.createObjectStore('thumbnails');
        }
        if (oldVersion < 3) db.createObjectStore('waveforms');
        if (oldVersion < 4) {
          db.createObjectStore('smallCopies');
          db.createObjectStore('versions');
        }
        if (oldVersion < 5) db.createObjectStore('cloudSync', { keyPath: 'id' });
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

  return {
    async run(action) {
      try {
        return await action(await connect());
      } catch (error) {
        throw toStorageError(error);
      }
    },
  };
}
