import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { WorkspaceId } from '@/features/workspaces/registry';

export const PREVIEW_QUALITIES = ['full', 'half', 'quarter'] as const;
export type PreviewQuality = (typeof PREVIEW_QUALITIES)[number];

/** Interface preferences only. Anything that belongs to a project goes in the project. */
interface UiState {
  lastWorkspace: Record<string, WorkspaceId>;
  snapToGrid: boolean;
  previewQuality: PreviewQuality;
  /** Whether the preview uses smaller copies of large videos. */
  smallCopies: boolean;
  /** Folded parts of the side panels, by title. */
  openSections: Record<string, boolean>;
  setSectionOpen(title: string, open: boolean): void;
  setPreviewQuality(quality: PreviewQuality): void;
  setSmallCopies(smallCopies: boolean): void;
  setSnapToGrid(snapToGrid: boolean): void;
  rememberWorkspace(projectId: string, workspace: WorkspaceId): void;
}

export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      lastWorkspace: {},
      snapToGrid: false,
      previewQuality: 'full',
      smallCopies: true,
      openSections: {},
      setSectionOpen: (title, open) => set((state) => ({ openSections: { ...state.openSections, [title]: open } })),
      setPreviewQuality: (previewQuality) => set({ previewQuality }),
      setSmallCopies: (smallCopies) => set({ smallCopies }),
      setSnapToGrid: (snapToGrid) => set({ snapToGrid }),
      rememberWorkspace: (projectId, workspace) =>
        set((state) => ({ lastWorkspace: { ...state.lastWorkspace, [projectId]: workspace } })),
    }),
    { name: 'mcs-ui', version: 1 },
  ),
);
