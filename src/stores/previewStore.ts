import { create } from 'zustand';
import type { Placement } from '@/core/timeline/placement';

interface PreviewState {
  /** A placement that is being dragged and not saved yet. */
  draft: { clipId: string; picture: Placement } | undefined;
  setDraft(draft: PreviewState['draft']): void;
}

export const usePreviewStore = create<PreviewState>()((set) => ({
  draft: undefined,
  setDraft: (draft) => set({ draft }),
}));
