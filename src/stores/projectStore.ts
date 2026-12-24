import { create } from 'zustand';
import type { MediaItem } from '@/core/media/schema';
import { share } from '@/core/project/share';
import { addAssets, removeAsset, replaceAsset } from '@/core/project/assets';
import { createProject, duplicateProject, uniqueName } from '@/core/project/createProject';
import {
  projectNameSchema,
  toSummary,
  type Project,
  type ExportSettings, type ProjectSettings,
  type ProjectSummary,
} from '@/core/project/schema';
import { appendAudioClip, appendPicture } from '@/core/timeline/edit';
import { EMPTY_HISTORY, HistoryMismatchError, planStep, record, type History } from '@/core/timeline/history';
import { projectRepository } from '@/services/storage';
import type { ProjectRepository, UnreadableProject } from '@/services/storage/projectRepository';
import { errorMessage } from './errorMessage';

export interface ProjectState {
  library: {
    status: 'idle' | 'loading' | 'ready' | 'error';
    projects: ProjectSummary[];
    unreadable: UnreadableProject[];
    error?: string;
  };
  current:
    | { status: 'none' }
    | { status: 'loading' | 'missing'; id: string }
    | { status: 'error'; id: string; error: string }
    | { status: 'ready'; id: string; project: Project };
  /** State of the most recent write. */
  save: 'saved' | 'saving' | 'error';
  /** Timeline edits of the open project that can be undone or redone. Lasts until the project is closed. */
  history: History;

  loadLibrary(): Promise<void>;
  openProject(id: string): Promise<void>;
  /** Shows what is stored now, after something other than an edit changed it. */
  refreshProject(id: string): Promise<void>;
  closeProject(): void;
  createProject(name: string, settings: ProjectSettings): Promise<Project>;
  renameProject(id: string, name: string): Promise<void>;
  updateSettings(id: string, settings: ProjectSettings): Promise<void>;
  /** Remembers how the user exported last. Not an edit, so not part of undo. */
  updateExportSettings(id: string, exportSettings: ExportSettings): Promise<void>;
  addMedia(id: string, items: readonly MediaItem[]): Promise<void>;
  removeMedia(id: string, assetId: string): Promise<void>;
  /** Uses another file in place of a missing one. Can be undone. */
  replaceMedia(id: string, assetId: string, item: MediaItem): Promise<void>;
  /** Every change to the timeline goes through here, so that it can be undone. Edits run one after another. */
  edit(id: string, label: string, recipe: (project: Project) => Project): Promise<void>;
  addAudioClip(id: string, assetId: string, trackId?: string): Promise<string | undefined>;
  /** Puts a video or image on the timeline and returns the new clip's ID. */
  addPicture(id: string, assetId: string, trackId: string | undefined, withSound: boolean): Promise<string | undefined>;
  /** Does nothing when there is no such step. */
  step(direction: 'undo' | 'redo'): Promise<void>;
/** Goes back to an earlier version. */
  restoreVersion(id: string, savedAt: number): Promise<void>;
  duplicateProject(id: string): Promise<Project>;
  /** Adds a project from a backup as a new project. Never replaces an existing one. */
  restoreProject(project: Project): Promise<Project>;
  deleteProject(id: string): Promise<void>;
}

/** Actions that write reject on failure, so the screen that started them can keep the user's input. */
export function createProjectStore(repository: ProjectRepository) {
  return create<ProjectState>()((set, get) => {
    let pendingWrites = 0;
    /** Edits and undo steps each build on the one before, so they never overlap. */
    let edits: Promise<unknown> = Promise.resolve();

    async function write<T>(action: () => Promise<T>): Promise<T> {
      pendingWrites += 1;
      set({ save: 'saving' });
      let outcome: 'saved' | 'error' = 'error';
      try {
        const result = await action();
        outcome = 'saved';
        return result;
      } finally {
        pendingWrites -= 1;
        if (outcome === 'error' || pendingWrites === 0) set({ save: outcome });
      }
    }

    const putInLibrary = (project: Project) =>
      set(({ library }) => ({
        library: {
          ...library,
          projects: [toSummary(project), ...library.projects.filter((p) => p.id !== project.id)],
        },
      }));

    async function change(id: string, recipe: (project: Project) => Project): Promise<Project> {
      const stored = await write(() => repository.update(id, recipe));
      const open = get().current;
      const project = open.status === 'ready' && open.id === id ? share(open.project, stored) : stored;
      putInLibrary(project);
      const { current } = get();
      if (current.status === 'ready' && current.id === id) set({ current: { status: 'ready', id, project } });
      return project;
    }

    function inTurn<T>(action: () => Promise<T>): Promise<T> {
      const result = edits.then(action);
      edits = result.catch(() => undefined);
      return result;
    }

    const isOpen = (id: string) => {
      const { current } = get();
      return current.status === 'ready' && current.id === id;
    };

    return {
      library: { status: 'idle', projects: [], unreadable: [] },
      current: { status: 'none' },
      save: 'saved',
      history: EMPTY_HISTORY,

      async loadLibrary() {
        // Keep showing what we have while refreshing.
        if (get().library.status !== 'ready') set(({ library }) => ({ library: { ...library, status: 'loading' } }));
        try {
          set({ library: { status: 'ready', ...(await repository.list()) } });
        } catch (error) {
          set(({ library }) => ({ library: { ...library, status: 'error', error: errorMessage(error) } }));
        }
      },

      async openProject(id) {
        const loading = { status: 'loading' as const, id };
        set({ current: loading, save: 'saved', history: EMPTY_HISTORY });
        let next: ProjectState['current'];
        try {
          const project = await repository.get(id);
          next = project ? { status: 'ready', id, project } : { status: 'missing', id };
        } catch (error) {
          next = { status: 'error', id, error: errorMessage(error) };
        }
        // Ignore a slow result if the user has moved on to something else.
        if (get().current === loading) set({ current: next });
      },

      refreshProject: (id) =>
        inTurn(async () => {
          const project = await repository.get(id);
          // The steps so far belong to another timeline.
          if (project && isOpen(id)) set({ current: { status: 'ready', id, project }, history: EMPTY_HISTORY });
        }),

      closeProject: () => set({ current: { status: 'none' }, history: EMPTY_HISTORY }),

      async createProject(name, settings) {
        const project = createProject(name, settings);
        await write(() => repository.add(project));
        putInLibrary(project);
        return project;
      },

      async renameProject(id, name) {
        const cleanName = projectNameSchema.parse(name);
        await change(id, (project) => ({ ...project, name: cleanName }));
      },

      async updateSettings(id, settings) {
        await change(id, (project) => ({ ...project, settings }));
      },

      async updateExportSettings(id, exportSettings) {
        await change(id, (project) => ({ ...project, exportSettings }));
      },

      async addMedia(id, items) {
        await change(id, (project) => addAssets(project, items));
      },

      async removeMedia(id, assetId) {
        await change(id, (project) => removeAsset(project, assetId));
      },

      replaceMedia: (id, assetId, item) => get().edit(id, 'Replace file', (project) => replaceAsset(project, assetId, item)),

      edit: (id, label, recipe) =>
        inTurn(async () => {
          let before: Project | undefined;
          const { current } = get();
          const after = await change(id, (project) => recipe((before = current.status === 'ready' ? share(current.project, project) : project)));
          if (before && isOpen(id)) set({ history: record(get().history, label, before, after) });
        }),

      async addAudioClip(id, assetId, trackId) {
        let clipId: string | undefined;
        await get().edit(id, 'Add clip', (project) => {
          const result = appendAudioClip(project, assetId, trackId);
          clipId = result.selectClip;
          return result.project;
        });
        return clipId;
      },

      async addPicture(id, assetId, trackId, withSound) {
        let clipId: string | undefined;
        await get().edit(id, 'Add clip', (project) => {
          const result = appendPicture(project, assetId, trackId, withSound);
          clipId = result.selectClip;
          return result.project;
        });
        return clipId;
      },

      step: (direction) =>
        inTurn(async () => {
          const { current, history } = get();
          const plan = planStep(history, direction);
          if (current.status !== 'ready' || !plan) return;
          try {
            await change(current.id, plan.apply);
            if (isOpen(current.id)) set({ history: plan.history });
          } catch (error) {
            // Show what the other tab did, and start afresh from there.
            if (error instanceof HistoryMismatchError) await get().openProject(current.id);
            throw error;
          }
        }),

      async restoreProject(source) {
        const names = get().library.projects.map((p) => p.name);
        const project = duplicateProject(source, uniqueName(source.name, names));
        await write(() => repository.add(project));
        putInLibrary(project);
        return project;
      },

      restoreVersion: (id, savedAt) =>
        inTurn(async () => {
          putInLibrary(await write(() => repository.restoreVersion(id, savedAt)));
          // The steps so far belong to another timeline.
          if (isOpen(id)) await get().openProject(id);
        }),

      async duplicateProject(id) {
        const copy = await write(async () => {
          const source = await repository.get(id);
          if (!source) throw new Error('This project no longer exists on this device.');
          const names = get().library.projects.map((p) => p.name);
          const duplicate = duplicateProject(source, uniqueName(source.name, [source.name, ...names]));
          await repository.add(duplicate);
          return duplicate;
        });
        putInLibrary(copy);
        return copy;
      },

      async deleteProject(id) {
        await write(() => repository.remove(id));
        set(({ library, current }) => ({
          library: { ...library, projects: library.projects.filter((p) => p.id !== id) },
          current: current.status !== 'none' && current.id === id ? { status: 'none' } : current,
        }));
      },
    };
  });
}

export const useProjectStore = createProjectStore(projectRepository);
