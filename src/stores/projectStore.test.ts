import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultSettings } from '@/core/project/presets';
import { createDatabase } from '@/services/storage/database';
import { createIndexedDbProjectRepository } from '@/services/storage/indexedDbProjectRepository';
import type { ProjectRepository } from '@/services/storage/projectRepository';
import { sampleItem } from '@/test/mediaSamples';
import { createProjectStore } from './projectStore';

let repository: ProjectRepository;
let store: ReturnType<typeof createProjectStore>;
let counter = 0;

beforeEach(() => {
  repository = createIndexedDbProjectRepository(createDatabase(`store-${counter++}`));
  store = createProjectStore(repository);
});

const names = () => store.getState().library.projects.map((p) => p.name);

describe('project store', () => {
  it('creates, renames, duplicates and deletes', async () => {
    const { createProject, renameProject, duplicateProject, deleteProject } = store.getState();
    const project = await createProject('Demo', defaultSettings());
    await renameProject(project.id, 'Film');
    await duplicateProject(project.id);
    expect(names()).toEqual(['Film 2', 'Film']);
    await deleteProject(project.id);
    expect(names()).toEqual(['Film 2']);

    // The database agrees with what is on screen.
    await store.getState().loadLibrary();
    expect(names()).toEqual(['Film 2']);
  });

  it('keeps the open project in step with changes', async () => {
    const project = await store.getState().createProject('Demo', defaultSettings());
    await store.getState().openProject(project.id);
    await store.getState().updateSettings(project.id, { ...project.settings, sampleRate: 44_100 });
    expect(store.getState().current).toMatchObject({ status: 'ready', project: { settings: { sampleRate: 44_100 } } });
  });

  it('reports a project that does not exist', async () => {
    await store.getState().openProject('nope');
    expect(store.getState().current).toEqual({ status: 'missing', id: 'nope' });
  });

  it('ignores a slow project when another was opened after it', async () => {
    const slow = await store.getState().createProject('Slow', defaultSettings());
    const fast = await store.getState().createProject('Fast', defaultSettings());
    const get = repository.get.bind(repository);
    vi.spyOn(repository, 'get').mockImplementation(async (id) => {
      if (id === slow.id) await new Promise((resolve) => setTimeout(resolve, 30));
      return get(id);
    });
    await Promise.all([store.getState().openProject(slow.id), store.getState().openProject(fast.id)]);
    expect(store.getState().current).toMatchObject({ status: 'ready', id: fast.id });
  });

  it('says so when a save fails, and recovers on the next one', async () => {
    const project = await store.getState().createProject('Demo', defaultSettings());
    vi.spyOn(repository, 'update').mockRejectedValueOnce(new Error('disk full'));
    await expect(store.getState().renameProject(project.id, 'Film')).rejects.toThrow('disk full');
    expect(store.getState().save).toBe('error');
    expect(names()).toEqual(['Demo']);
    await store.getState().renameProject(project.id, 'Film');
    expect(store.getState().save).toBe('saved');
  });

  describe('undo', () => {
    const clipStarts = () => {
      const { current } = store.getState();
      return current.status === 'ready' ? current.project.clips.map((clip) => clip.start) : undefined;
    };
    async function openWithClips() {
      const project = await store.getState().createProject('Demo', defaultSettings());
      await store.getState().openProject(project.id);
      await store.getState().addMedia(project.id, [sampleItem('a')]);
      await Promise.all([store.getState().addAudioClip(project.id, 'a'), store.getState().addAudioClip(project.id, 'a')]);
      return project.id;
    }

    it('undoes and redoes saved edits, even when asked faster than they can be saved', async () => {
      const id = await openWithClips();
      expect(clipStarts()).toEqual([0, 2_000_000]);
      const { step } = store.getState();
      await Promise.all([step('undo'), step('undo'), step('undo')]);
      expect((await repository.get(id))?.clips).toEqual([]);
      await Promise.all([step('redo'), step('redo'), step('redo')]);
      expect(clipStarts()).toEqual([0, 2_000_000]);
      expect((await repository.get(id))?.clips).toHaveLength(2);
    });

    it('does not record an edit that failed', async () => {
      const id = await openWithClips();
      await expect(store.getState().addAudioClip(id, 'unknown')).rejects.toThrow('Only files with sound');
      expect(store.getState().history.past).toHaveLength(2);
    });

    it('never overwrites an edit from another tab', async () => {
      const id = await openWithClips();
      await repository.update(id, (project) => ({ ...project, clips: project.clips.slice(0, 1) }));
      await expect(store.getState().step('undo')).rejects.toThrow('another tab');
      expect(clipStarts()).toEqual([0]);
      expect(store.getState().history.past).toEqual([]);
    });

    it('forgets the steps when another project is opened', async () => {
      await openWithClips();
      const other = await store.getState().createProject('Other', defaultSettings());
      await store.getState().openProject(other.id);
      expect(store.getState().history.past).toEqual([]);
    });
  });
});
