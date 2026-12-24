import { openDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createProject } from '@/core/project/createProject';
import { addAssets } from '@/core/project/assets';
import { defaultSettings } from '@/core/project/presets';
import { createDatabase } from './database';
import { createIndexedDbProjectRepository } from './indexedDbProjectRepository';
import { appendAudioClip } from '@/core/timeline/edit';
import { sampleItem } from '@/test/mediaSamples';
import type { ProjectRepository } from './projectRepository';

let dbName: string;
let repository: ProjectRepository;
let counter = 0;

beforeEach(() => {
  dbName = `test-${counter++}`;
  repository = createIndexedDbProjectRepository(createDatabase(dbName));
});

const demo = () => createProject('Demo', defaultSettings());

describe('IndexedDB project repository', () => {
  it('keeps projects after the app restarts', async () => {
    const project = demo();
    await repository.add(project);
    expect(await createIndexedDbProjectRepository(createDatabase(dbName)).get(project.id)).toEqual(project);
  });

  it('updates and counts revisions', async () => {
    const project = demo();
    await repository.add(project);
    const updated = await repository.update(project.id, (p) => ({ ...p, name: 'Renamed' }));
    expect(updated).toMatchObject({ name: 'Renamed', revision: 1 });
    expect(await repository.get(project.id)).toEqual(updated);
  });

  it('does not lose changes made at the same moment in two tabs', async () => {
    const project = demo();
    await repository.add(project);
    const otherTab = createIndexedDbProjectRepository(createDatabase(dbName));
    await Promise.all([
      repository.update(project.id, (p) => ({ ...p, name: 'Renamed' })),
      otherTab.update(project.id, (p) => ({ ...p, settings: { ...p.settings, sampleRate: 44_100 } })),
    ]);
    expect(await repository.get(project.id)).toMatchObject({
      name: 'Renamed',
      revision: 2,
      settings: { sampleRate: 44_100 },
    });
  });

  it('leaves the saved project alone when a change is invalid', async () => {
    const project = demo();
    await repository.add(project);
    await expect(repository.update(project.id, (p) => ({ ...p, name: '' }))).rejects.toThrow();
    expect(await repository.get(project.id)).toEqual(project);
  });

  it('refuses to update a project that was deleted', async () => {
    const project = demo();
    await repository.add(project);
    await repository.remove(project.id);
    await expect(repository.update(project.id, (p) => p)).rejects.toThrow('no longer exists');
  });

  it('lists good projects and reports damaged ones without deleting them', async () => {
    await repository.add(demo());
    const db = await openDB(dbName);
    await db.put('projects', { id: 'broken', name: 'Old one', schemaVersion: 1 });
    await db.put('projects', { id: 'future', name: 'New one', schemaVersion: 99 });
    const { projects, unreadable } = await repository.list();
    expect(projects.map((p) => p.name)).toEqual(['Demo']);
    expect(unreadable).toEqual([
      { id: 'broken', name: 'Old one', reason: 'damaged' },
      { id: 'future', name: 'New one', reason: 'too-new' },
    ]);
    expect(await db.count('projects')).toBe(3);
    db.close();
  });

  it('explains when the browser blocks storage', async () => {
    const open = vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    await expect(repository.list()).rejects.toThrow('isn’t letting the app store data');
    open.mockRestore();
    await expect(repository.list()).resolves.toEqual({ projects: [], unreadable: [] });
  });

  it('keeps projects saved by the first release when the database is upgraded', async () => {
    const project = demo();
    const v1 = await openDB(dbName, 1, { upgrade: (db) => void db.createObjectStore('projects', { keyPath: 'id' }) });
    await v1.put('projects', project);
    v1.close();
    expect(await repository.get(project.id)).toEqual(project);
    const upgraded = await openDB(dbName);
    expect([...upgraded.objectStoreNames]).toEqual(['cloudSync', 'media', 'mediaFiles', 'projects', 'smallCopies', 'thumbnails', 'versions', 'waveforms']);
    upgraded.close();
  });
});

describe('earlier versions', () => {
  const MINUTE = 60_000;
  let now = Date.UTC(2026, 0, 1);
  beforeEach(() => vi.spyOn(Date, 'now').mockImplementation(() => now));
  afterEach(() => vi.restoreAllMocks());

  /** A project with one clip, and a way to change it some minutes later. */
  async function edited() {
    const { project } = appendAudioClip(addAssets(demo(), [sampleItem('song')]), 'song');
    await repository.add({ ...project, updatedAt: now });
    const rename = (name: string, minutes: number) => {
      now += minutes * MINUTE;
      return repository.update(project.id, (p) => ({ ...p, name }));
    };
    return { id: project.id, rename };
  }

  it('keeps one after a pause, and one for every ten minutes of work', async () => {
    const { id, rename } = await edited();
    await rename('A', 1);
    expect(await repository.listVersions(id)).toHaveLength(1);
    for (let i = 0; i < 9; i++) await rename(`B${i}`, 1);
    expect(await repository.listVersions(id)).toHaveLength(1);
    await rename('C', 1);
    await rename('D', 1);
    expect(await repository.listVersions(id)).toHaveLength(2);
    await rename('After lunch', 60);
    const versions = await repository.listVersions(id);
    expect(versions).toHaveLength(3);
    expect(versions[0]).toMatchObject({ savedAt: now - 60 * MINUTE, clips: 1 });
  });

  it('goes back, and can return from that too', async () => {
    const { id, rename } = await edited();
    await rename('Good', 1);
    await rename('Bad', 60);
    const [good] = await repository.listVersions(id);
    const restored = await repository.restoreVersion(id, good?.savedAt ?? 0);
    expect(restored).toMatchObject({ id, name: 'Good' });
    expect(restored.revision).toBe(3);
    const [bad] = await repository.listVersions(id);
    expect(await repository.restoreVersion(id, bad?.savedAt ?? 0)).toMatchObject({ name: 'Bad' });
    await expect(repository.restoreVersion(id, 5)).rejects.toThrow('no longer there');
    expect(await repository.get(id)).toMatchObject({ name: 'Bad' });
  });

  it('keeps the newest thirty, of this project alone, and removes them with it', async () => {
    const [first, second] = [await edited(), await edited()];
    await second.rename('Other', 60);
    for (let i = 0; i < 35; i++) await first.rename(`${i}`, 20);
    expect(await repository.listVersions(first.id)).toHaveLength(30);
    expect(await repository.listVersions(second.id)).toHaveLength(1);
    await repository.remove(first.id);
    expect(await repository.listVersions(first.id)).toEqual([]);
    expect(await repository.listVersions(second.id)).toHaveLength(1);
  });
});
