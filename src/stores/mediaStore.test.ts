// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_FILE_BYTES } from '@/core/media/schema';
import type { ProbeMedia } from '@/services/media/probeMedia';
import { createDatabase } from '@/services/storage/database';
import { createIndexedDbMediaRepository, type MediaRepository } from '@/services/storage/mediaRepository';
import { mp3Bytes, sampleItem } from '@/test/mediaSamples';
import { createMediaStore } from './mediaStore';

let repository: MediaRepository;
let counter = 0;
let available = 1e9;

const { kind, mimeType, duration, width, height, frameRate, videoCodec, audioCodec, sampleRate, channels, decodable } =
  sampleItem('x');
const details = { kind, mimeType, duration, width, height, frameRate, videoCodec, audioCodec, sampleRate, channels, decodable };

/** Stands in for the worker, which needs a real browser and is covered by the browser tests. */
const probe: ProbeMedia = async (file, signal) => {
  signal.throwIfAborted();
  const text = await file.text();
  if (text === 'bad') throw new Error('This file is damaged or can’t be read.');
  return { details, thumbnail: null, fingerprint: text };
};
const makeStore = (customProbe = probe) =>
  createMediaStore({ repository, probe: customProbe, getSpace: () => Promise.resolve({ used: 0, available }) });
const file = (content: string, name = `${content}.mp3`) => new File([content], name);

beforeEach(() => {
  available = 1e9;
  repository = createIndexedDbMediaRepository(createDatabase(`media-store-${counter++}`));
});

describe('importing', () => {
  it('continues past a bad file and explains it', async () => {
    const store = makeStore();
    await store.getState().importFiles([file('one'), file('bad'), file('two')]);
    expect(store.getState().jobs.map((job) => job.status)).toEqual(['added', 'failed', 'added']);
    expect(store.getState().jobs[1]?.message).toContain('damaged');
    expect((await repository.list()).map((item) => item.name).sort()).toEqual(['one.mp3', 'two.mp3']);
    expect(store.getState().importing).toBe(false);
  });

  it('recognizes the same content under another name, even after a restart', async () => {
    await makeStore().getState().importFiles([file('one')]);
    const store = makeStore();
    const onItem = vi.fn(() => Promise.resolve());
    await store.getState().importFiles([file('one', 'copy.mp3')], onItem);
    expect(store.getState().jobs[0]?.status).toBe('duplicate');
    expect(onItem).toHaveBeenCalledWith(expect.objectContaining({ name: 'one.mp3' }));
    expect(await repository.list()).toHaveLength(1);
  });

  it('stores the checked file type, not the claimed one', async () => {
    const store = makeStore();
    await store.getState().importFiles([new File(['one'], 'page.html', { type: 'text/html' })]);
    const id = store.getState().items[0]?.id ?? '';
    expect((await repository.getFile(id))?.type).toBe('audio/mpeg');
  });

  it('refuses files that are too large or do not fit', async () => {
    const store = makeStore();
    const huge = file('huge');
    Object.defineProperty(huge, 'size', { value: MAX_FILE_BYTES + 1 });
    available = 2;
    await store.getState().importFiles([huge, file('one')]);
    expect(store.getState().jobs.map((job) => job.message)).toEqual([
      expect.stringContaining('4 GB'),
      expect.stringContaining('storage space'),
    ]);
  });

  it('cancels the current file and the ones after it, then can import again', async () => {
    const hanging: ProbeMedia = (_file, signal) =>
      new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason as Error)));
    const customProbe = vi.fn(probe).mockImplementationOnce(hanging);
    const store = makeStore(customProbe);
    const running = store.getState().importFiles([file('one'), file('two')]);
    await vi.waitFor(() => expect(customProbe).toHaveBeenCalled());
    store.getState().cancelImport();
    await running;
    expect(store.getState().jobs.map((job) => job.status)).toEqual(['cancelled', 'cancelled']);
    expect(await repository.list()).toEqual([]);
    await store.getState().importFiles([file('one')]);
    expect(store.getState().jobs.map((job) => job.status)).toEqual(['added']);
  });

  it('runs overlapping imports one file at a time', async () => {
    let active = 0;
    let most = 0;
    const store = makeStore(async (blob, signal) => {
      most = Math.max(most, ++active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active -= 1;
      return probe(blob, signal);
    });
    await Promise.all([
      store.getState().importFiles([file('one'), file('two')]),
      store.getState().importFiles([file('three')]),
    ]);
    expect(most).toBe(1);
    expect(store.getState().items).toHaveLength(3);
  });
});

describe('files of a synced project', () => {
  const missing = [{ id: 'from-laptop', kind, duration, sizeBytes: 3 }];

  it('take the place of the missing one, even when the file is already here', async () => {
    const store = makeStore();
    await store.getState().importFiles([file('one')]);
    const found: string[] = [];
    await store.getState().importFiles([file('one'), file('three')], async (item) => void found.push(item.id), () => missing);
    expect(found).toEqual(['from-laptop', 'file-three']);
    expect(await repository.getFile('from-laptop')).toBeDefined();
  });

  it('get the same ID on every device', async () => {
    await makeStore().getState().importFiles([file('one')]);
    expect((await repository.list())[0]?.id).toBe('file-one');
  });
});

describe('restoring a backup', () => {
  const entry = (id: string) => ({ item: sampleItem(id), file: new Blob([mp3Bytes]), thumbnail: null });

  it('adds only what is not there yet', async () => {
    const store = makeStore();
    await repository.add(sampleItem('a'), new Blob([mp3Bytes]), null);
    expect(await store.getState().restore([entry('a'), entry('b')])).toEqual(['b']);
    expect(store.getState().items).toHaveLength(2);
  });

  it('leaves nothing behind when it fails halfway', async () => {
    const store = makeStore();
    const add = repository.add.bind(repository);
    vi.spyOn(repository, 'add').mockImplementation((item, ...rest) =>
      item.id === 'b' ? Promise.reject(new Error('disk full')) : add(item, ...rest),
    );
    await expect(store.getState().restore([entry('a'), entry('b')])).rejects.toThrow('disk full');
    expect(await repository.list()).toEqual([]);
  });
});
