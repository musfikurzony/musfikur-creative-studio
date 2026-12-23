import { create } from 'zustand';
import { createProject, duplicateProject, uniqueName } from '@/core/project/createProject';
import {
  projectNameSchema,
  toSummary,
  type Project,
  type ProjectSettings,
  type ProjectSummary,
} from '@/core/project/schema';
import { createIndexedDbProjectRepository } from '@/services/storage/indexedDbProjectRepository';
import type { ProjectRepository, UnreadableProject } from '@/services/storage/projectRepository';

export const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : 'Something went wrong.';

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

  loadLibrary(): Promise<void>;
  openProject(id: string): Promise<void>;
  closeProject(): void;
  createProject(name: string, settings: ProjectSettings): Promise<Project>;
  renameProject(id: string, name: string): Promise<void>;
  updateSettings(id: string, settings: ProjectSettings): Promise<void>;
  duplicateProject(id: string): Promise<Project>;
  deleteProject(id: string): Promise<void>;
}

/** Actions that write reject on failure, so the screen that started them can keep the user's input. */
export function createProjectStore(repository: ProjectRepository) {
  return create<ProjectState>()((set, get) => {
    let pendingWrites = 0;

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

    async function change(id: string, recipe: (project: Project) => Project): Promise<void> {
      const project = await write(() => repository.update(id, recipe));
      putInLibrary(project);
      const { current } = get();
      if (current.status === 'ready' && current.id === id) set({ current: { status: 'ready', id, project } });
    }

    return {
      library: { status: 'idle', projects: [], unreadable: [] },
      current: { status: 'none' },
      save: 'saved',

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
        set({ current: loading, save: 'saved' });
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

      closeProject: () => set({ current: { status: 'none' } }),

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

      updateSettings: (id, settings) => change(id, (project) => ({ ...project, settings })),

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

export const useProjectStore = createProjectStore(createIndexedDbProjectRepository());
