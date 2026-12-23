import type { WaveformData } from '@/core/audio/waveform';
import { mediaItemSchema, type MediaItem } from '@/core/media/schema';
import type { StudioDatabase } from './database';
import { StorageError } from './errors';

export interface MediaRepository {
  list(): Promise<MediaItem[]>;
  /** Stores the details, the original file and the thumbnail together, or none of them. */
  add(item: MediaItem, file: Blob, thumbnail: Blob | null): Promise<void>;
  rename(id: string, name: string): Promise<MediaItem>;
  /** A handle to the file. The browser reads it from disk as needed. */
  getFile(id: string): Promise<Blob | undefined>;
  getThumbnail(id: string): Promise<Blob | undefined>;
  /** A waveform saved earlier, or undefined when it has to be made. */
  getWaveform(id: string): Promise<WaveformData | undefined>;
  /** Ignored when the file has been deleted in the meantime. */
  saveWaveform(id: string, waveform: WaveformData): Promise<void>;
  /** The files that have a smaller copy for the preview. */
  listSmallCopies(): Promise<string[]>;
  getSmallCopy(id: string): Promise<Blob | undefined>;
  /** Ignored when the file has been deleted in the meantime. */
  saveSmallCopy(id: string, copy: Blob): Promise<void>;
  removeSmallCopies(): Promise<void>;
  remove(id: string): Promise<void>;
}

const STORES = ['media', 'mediaFiles', 'thumbnails', 'waveforms', 'smallCopies'] as const;

export function createIndexedDbMediaRepository({ run }: StudioDatabase): MediaRepository {
  return {
    list: () =>
      run(async (db) =>
        (await db.getAll('media')).flatMap((record) => {
          const result = mediaItemSchema.safeParse(record);
          if (!result.success) console.warn('Skipped a damaged media record', result.error);
          return result.success ? [result.data] : [];
        }),
      ),

    add: (item, file, thumbnail) =>
      run(async (db) => {
        const tx = db.transaction(STORES, 'readwrite');
        const writes = [
          tx.objectStore('media').add(item),
          tx.objectStore('mediaFiles').add(file, item.id),
          ...(thumbnail ? [tx.objectStore('thumbnails').add(thumbnail, item.id)] : []),
          tx.done,
        ];
        try {
          await Promise.all(writes);
        } catch (error) {
          // Every request fails with the transaction. Only the first reason matters.
          await Promise.allSettled(writes);
          throw error;
        }
      }),

    rename: (id, name) =>
      run(async (db) => {
        const tx = db.transaction('media', 'readwrite');
        const record = mediaItemSchema.safeParse(await tx.store.get(id));
        if (!record.success) throw new StorageError('This file is no longer in the library.');
        const item = { ...record.data, name };
        await Promise.all([tx.store.put(item), tx.done]);
        return item;
      }),

    getFile: (id) => run((db) => db.get('mediaFiles', id)),
    getThumbnail: (id) => run((db) => db.get('thumbnails', id)),

    getWaveform: (id) =>
      run(async (db) => {
        const data = (await db.get('waveforms', id)) as WaveformData | undefined;
        return data?.version === 1 ? data : undefined;
      }),

    saveWaveform: (id, waveform) =>
      run(async (db) => {
        const tx = db.transaction(['media', 'waveforms'], 'readwrite');
        if (await tx.objectStore('media').getKey(id)) await tx.objectStore('waveforms').put(waveform, id);
        await tx.done;
      }),

    listSmallCopies: () => run((db) => db.getAllKeys('smallCopies')),
    getSmallCopy: (id) => run((db) => db.get('smallCopies', id)),
    removeSmallCopies: () => run((db) => db.clear('smallCopies')),

    saveSmallCopy: (id, copy) =>
      run(async (db) => {
        const tx = db.transaction(['media', 'smallCopies'], 'readwrite');
        if (await tx.objectStore('media').getKey(id)) await tx.objectStore('smallCopies').put(copy, id);
        await tx.done;
      }),

    remove: (id) =>
      run(async (db) => {
        const tx = db.transaction(STORES, 'readwrite');
        await Promise.all([...STORES.map((store) => tx.objectStore(store).delete(id)), tx.done]);
      }),
  };
}
