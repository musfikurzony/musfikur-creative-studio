import { create } from 'zustand';
import { cleanMediaName, MAX_FILE_BYTES, type MediaItem } from '@/core/media/schema';
import { createId } from '@/core/project/createProject';
import type { BackupMedia } from '@/services/backup/projectBackup';
import { probeMedia, type ProbeMedia } from '@/services/media/probeMedia';
import { mediaRepository } from '@/services/storage';
import type { MediaRepository } from '@/services/storage/mediaRepository';
import { getStorageSpace, requestPersistence } from '@/services/storage/storageSpace';
import { errorMessage } from './errorMessage';

export interface ImportJob {
  id: string;
  name: string;
  status: 'waiting' | 'working' | 'added' | 'duplicate' | 'failed' | 'cancelled';
  message?: string;
}

export interface MediaState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  error?: string;
  items: MediaItem[];
  jobs: ImportJob[];
  importing: boolean;

  load(): Promise<void>;
  /**
   * Imports files one at a time, so memory use stays flat however many are chosen.
   * `onItem` runs for each file that is now in the library, including ones that already were.
   */
  importFiles(files: readonly File[], onItem?: (item: MediaItem) => Promise<void>): Promise<void>;
  cancelImport(): void;
  clearJobs(): void;
  rename(id: string, name: string): Promise<void>;
  remove(id: string): Promise<void>;
  /** Puts media from a backup into the library, skipping what is already there. Returns the IDs that were added. */
  restore(media: readonly BackupMedia[]): Promise<string[]>;
}

interface Dependencies {
  repository: MediaRepository;
  probe: ProbeMedia;
  getSpace: typeof getStorageSpace;
}

export function createMediaStore({ repository, probe, getSpace }: Dependencies) {
  return create<MediaState>()((set, get) => {
    let controller = new AbortController();
    // Later imports join the end of this chain instead of running side by side.
    let queue: Promise<void> = Promise.resolve();
    let queued = 0;

    const updateJob = (id: string, change: Partial<ImportJob>) =>
      set(({ jobs }) => ({ jobs: jobs.map((job) => (job.id === id ? { ...job, ...change } : job)) }));

    async function importOne(file: File, signal: AbortSignal): Promise<{ item: MediaItem; duplicate: boolean }> {
      if (file.size > MAX_FILE_BYTES) throw new Error('This file is larger than the 4 GB limit.');
      const space = await getSpace();
      if (space && file.size > space.available) throw new Error('There isn’t enough storage space in this browser.');

      const { details, thumbnail, fingerprint } = await probe(file, signal);
      const existing = fingerprint && get().items.find((item) => item.fingerprint === fingerprint);
      if (existing) return { item: existing, duplicate: true };

      const item: MediaItem = {
        version: 1,
        id: createId(),
        name: cleanMediaName(file.name),
        sizeBytes: file.size,
        fingerprint,
        importedAt: Date.now(),
        ...details,
      };
      signal.throwIfAborted();
      // The checked type replaces the one the file claimed to have.
      await repository.add(item, file.slice(0, file.size, item.mimeType), thumbnail);
      set(({ items }) => ({ items: [item, ...items] }));
      return { item, duplicate: false };
    }

    return {
      status: 'idle',
      items: [],
      jobs: [],
      importing: false,

      async load() {
        if (get().status !== 'ready') set({ status: 'loading' });
        try {
          set({ items: await repository.list(), status: 'ready' });
        } catch (error) {
          set({ status: 'error', error: errorMessage(error) });
        }
      },

      importFiles(files, onItem) {
        if (files.length === 0) return Promise.resolve();
        if (queued === 0) {
          controller = new AbortController();
          set({ jobs: [] });
        }
        const { signal } = controller;
        const batch = files.map((file) => ({ file, id: createId() }));
        queued += 1;
        set(({ jobs }) => ({
          importing: true,
          jobs: [...jobs, ...batch.map(({ file, id }) => ({ id, name: cleanMediaName(file.name), status: 'waiting' as const }))],
        }));

        queue = queue.then(async () => {
          // Duplicates can only be spotted once we know what is already stored.
          if (get().status !== 'ready') await get().load();
          for (const { file, id } of batch) {
            if (signal.aborted) {
              updateJob(id, { status: 'cancelled' });
              continue;
            }
            updateJob(id, { status: 'working' });
            try {
              const { item, duplicate } = await importOne(file, signal);
              try {
                await onItem?.(item);
              } catch (error) {
                updateJob(id, { status: 'failed', message: `In your library, but not added to the project. ${errorMessage(error)}` });
                continue;
              }
              updateJob(id, { status: duplicate ? 'duplicate' : 'added' });
            } catch (error) {
              updateJob(id, signal.aborted ? { status: 'cancelled' } : { status: 'failed', message: errorMessage(error) });
            }
          }
          queued -= 1;
          if (queued === 0) set({ importing: false });
        });
        return queue;
      },

      cancelImport: () => controller.abort(new DOMException('Import cancelled', 'AbortError')),

      clearJobs: () => set({ jobs: [] }),

      async rename(id, name) {
        const renamed = await repository.rename(id, cleanMediaName(name));
        set(({ items }) => ({ items: items.map((item) => (item.id === id ? renamed : item)) }));
      },

      async remove(id) {
        await repository.remove(id);
        set(({ items }) => ({ items: items.filter((item) => item.id !== id) }));
      },

      async restore(media) {
        const present = new Set((await repository.list()).map((item) => item.id));
        const added: string[] = [];
        try {
          for (const { item, file, thumbnail } of media) {
            if (present.has(item.id)) continue;
            await repository.add(item, file, thumbnail);
            present.add(item.id);
            added.push(item.id);
          }
        } catch (error) {
          // All or nothing: do not leave half a backup behind.
          await Promise.allSettled(added.map((id) => repository.remove(id)));
          throw error;
        } finally {
          await get().load();
        }
        return added;
      },
    };
  });
}

export const useMediaStore = createMediaStore({
  repository: mediaRepository,
  probe: probeMedia,
  getSpace: getStorageSpace,
});

/** Called when the user first imports something, which is when losing data starts to matter. */
export const protectStorage = requestPersistence;
