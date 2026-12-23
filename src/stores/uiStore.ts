import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { WorkspaceId } from '@/features/workspaces/registry';

/** Interface preferences only. Anything that belongs to a project goes in the project. */
interface UiState {
  lastWorkspace: Record<string, WorkspaceId>;
  snapToGrid: boolean;
  /** Folded parts of the side panels, by title. */
  openSections: Record<string, boolean>;
  setSectionOpen(title: string, open: boolean): void;
  setSnapToGrid(snapToGrid: boolean): void;
  rememberWorkspace(projectId: string, workspace: WorkspaceId): void;
}

export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      lastWorkspace: {},
      snapToGrid: false,
      openSections: {},
      setSectionOpen: (title, open) => set((state) => ({ openSections: { ...state.openSections, [title]: open } })),
      setSnapToGrid: (snapToGrid) => set({ snapToGrid }),
      rememberWorkspace: (projectId, workspace) =>
        set((state) => ({ lastWorkspace: { ...state.lastWorkspace, [projectId]: workspace } })),
    }),
    { name: 'mcs-ui', version: 1 },
  ),
);
