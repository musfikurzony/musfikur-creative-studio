import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { WorkspaceId } from '@/features/workspaces/registry';

/** Interface preferences only. Anything that belongs to a project goes in the project. */
interface UiState {
  lastWorkspace: Record<string, WorkspaceId>;
  rememberWorkspace(projectId: string, workspace: WorkspaceId): void;
}

export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      lastWorkspace: {},
      rememberWorkspace: (projectId, workspace) =>
        set((state) => ({ lastWorkspace: { ...state.lastWorkspace, [projectId]: workspace } })),
    }),
    { name: 'mcs-ui', version: 1 },
  ),
);
