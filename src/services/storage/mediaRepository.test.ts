// @vitest-environment node
import { openDB } from 'idb';
import { beforeEach, expect, it, vi } from 'vitest';
import { mp3Bytes, sampleItem } from '@/test/mediaSamples';
import { createDatabase } from './database';
import { createIndexedDbMediaRepository, type MediaRepository } from './mediaRepository';

let name: string;
let repository: MediaRepository;
let counter = 0;
const file = new Blob([mp3Bytes], { type: 'audio/mpeg' });

beforeEach(() => {
  name = `media-${counter++}`;
  repository = createIndexedDbMediaRepository(createDatabase(name));
});

it('stores the original file byte for byte', async () => {
  await repository.add(sampleItem('a'), file, null);
  const stored = await repository.getFile('a');
  expect(new Uint8Array(await (stored as Blob).arrayBuffer())).toEqual(mp3Bytes);
  expect(await repository.list()).toEqual([sampleItem('a')]);
  expect(await repository.getThumbnail('a')).toBeUndefined();
});

it('saves nothing when one part fails', async () => {
  await repository.add(sampleItem('a'), file, null);
  // Same ID again: the details already exist, so the new thumbnail must not be stored either.
  await expect(repository.add(sampleItem('a'), file, new Blob(['thumb']))).rejects.toThrow();
  expect(await repository.getThumbnail('a')).toBeUndefined();
});

it('renames and removes', async () => {
  await repository.add(sampleItem('a'), file, new Blob(['thumb']));
  expect(await repository.rename('a', 'Intro')).toMatchObject({ name: 'Intro' });
  await repository.remove('a');
  expect(await repository.list()).toEqual([]);
  expect(await repository.getFile('a')).toBeUndefined();
  expect(await repository.getThumbnail('a')).toBeUndefined();
  await expect(repository.rename('a', 'Gone')).rejects.toThrow('no longer in the library');
});

it('skips a damaged record instead of hiding the whole library', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  await repository.add(sampleItem('a'), file, null);
  const db = await openDB(name);
  await db.put('media', { id: 'broken' });
  db.close();
  expect((await repository.list()).map((item) => item.id)).toEqual(['a']);
  expect(warn).toHaveBeenCalledOnce();
});

it('keeps waveforms only for files that exist', async () => {
  const waveform = { version: 1 as const, sampleRate: 1000, peaks: [new Int8Array([-5, 5])] };
  await repository.saveWaveform('a', waveform);
  expect(await repository.getWaveform('a')).toBeUndefined();
  await repository.add(sampleItem('a'), file, null);
  await repository.saveWaveform('a', waveform);
  expect(await repository.getWaveform('a')).toEqual(waveform);
  await repository.remove('a');
  expect(await repository.getWaveform('a')).toBeUndefined();
});

it('keeps smaller copies only of files that are there', async () => {
  await repository.add(sampleItem('a'), file, null);
  await repository.saveSmallCopy('a', new Blob(['small']));
  await repository.saveSmallCopy('gone', new Blob(['small']));
  expect(await repository.listSmallCopies()).toEqual(['a']);
  await repository.remove('a');
  expect(await repository.getSmallCopy('a')).toBeUndefined();
});
