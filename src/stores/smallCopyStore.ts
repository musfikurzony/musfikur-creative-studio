import { create } from 'zustand';
import { needsSmallCopy, SMALL_COPY_BITRATE } from '@/core/media/smallCopy';
import type { MediaItem } from '@/core/media/schema';
import { mediaRepository } from '@/services/storage';
import { getStorageSpace } from '@/services/storage/storageSpace';
import { requestSmallCopy } from '@/services/video/requestSmallCopy';
import { errorMessage } from './errorMessage';
import { useExportStore } from './exportStore';
import { usePlaybackStore } from './playbackStore';

interface SmallCopyState {
  /** Files whose smaller copy can be used. */
  ready: ReadonlySet<string>;
  /** The one that is being made, and how far it is. */
  working: { id: string; progress: number } | undefined;
  waiting: readonly string[];
  failed: ReadonlyMap<string, string>;
  /** Finds out which copies there are. Only the first call does anything. */
  load(): Promise<void>;
  /** Makes what is missing, one after the other, whenever nothing plays and nothing is exported. */
  ensure(items: readonly MediaItem[]): Promise<void>;
  /** Stops, and deletes all of them. */
  removeAll(): Promise<void>;
}

/** Smaller copies of large videos, for a smooth preview. Exports never use them. */
export const useSmallCopyStore = create<SmallCopyState>()((set, get) => {
  let loading: Promise<void> | undefined;
  let controller = new AbortController();
  const queue = new Map<string, MediaItem>();

  const isBusy = () => usePlaybackStore.getState().status !== 'stopped' || useExportStore.getState().busy;

  async function make(item: MediaItem, signal: AbortSignal) {
    const space = await getStorageSpace();
    const expected = ((item.duration ?? 0) / 1e6) * (SMALL_COPY_BITRATE / 8);
    // The user's own files must always have room.
    if (space && expected > space.available / 2) throw new Error('There isn’t enough storage space for it.');
    const file = await mediaRepository.getFile(item.id);
    if (!file) throw new Error('The file is missing from this device.');
    signal.throwIfAborted();
    const { result, pause } = requestSmallCopy(file, (progress) => set({ working: { id: item.id, progress } }), signal);
    const update = () => pause(isBusy());
    update();
    const stops = [usePlaybackStore.subscribe(update), useExportStore.subscribe(update)];
    try {
      const copy = await result;
      signal.throwIfAborted();
      await mediaRepository.saveSmallCopy(item.id, copy);
    } finally {
      for (const stop of stops) stop();
    }
  }

  async function work() {
    const { signal } = controller;
    for (let item = [...queue.values()][0]; item && !signal.aborted; item = [...queue.values()][0]) {
      const { id } = item;
      queue.delete(id);
      set({ working: { id, progress: 0 }, waiting: [...queue.keys()] });
      try {
        await make(item, signal);
        if (!signal.aborted) set(({ ready }) => ({ ready: new Set([...ready, id]) }));
      } catch (error) {
        // Everything works without the copy, so there is no message in the way.
        if (!signal.aborted) set(({ failed }) => ({ failed: new Map([...failed, [id, errorMessage(error)]]) }));
      }
    }
    if (!signal.aborted) set({ working: undefined });
  }

  return {
    ready: new Set(),
    working: undefined,
    waiting: [],
    failed: new Map(),

    load: () =>
      (loading ??= mediaRepository.listSmallCopies().then(
        (ids) => set({ ready: new Set(ids) }),
        () => undefined,
      )),

    async ensure(items) {
      const { signal } = controller;
      await get().load();
      if (signal.aborted) return;
      const { ready, failed, working } = get();
      for (const item of items) {
        if (needsSmallCopy(item) && !ready.has(item.id) && !failed.has(item.id) && working?.id !== item.id) queue.set(item.id, item);
      }
      set({ waiting: [...queue.keys()] });
      if (!working && queue.size > 0) void work();
    },

    async removeAll() {
      controller.abort();
      controller = new AbortController();
      queue.clear();
      set({ ready: new Set(), working: undefined, waiting: [], failed: new Map() });
      await mediaRepository.removeSmallCopies();
    },
  };
});
