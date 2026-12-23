import { openDB } from 'idb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createProject } from '@/core/project/createProject';
import { defaultSettings } from '@/core/project/presets';
import { createDatabase } from './database';
import { createIndexedDbProjectRepository } from './indexedDbProjectRepository';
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
    expect([...upgraded.objectStoreNames]).toEqual(['media', 'mediaFiles', 'projects', 'thumbnails', 'waveforms']);
    upgraded.close();
  });
});
