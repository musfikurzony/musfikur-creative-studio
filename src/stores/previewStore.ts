import { create } from 'zustand';
import type { Clip } from '@/core/timeline/timeline';

interface PreviewState {
  /** Changes to the picture of a clip that are being dragged or typed and not saved yet. */
  draft: { clipId: string; change: Partial<Clip> } | undefined;
  setDraft(draft: PreviewState['draft']): void;
}

export const usePreviewStore = create<PreviewState>()((set) => ({
  draft: undefined,
  setDraft: (draft) => set({ draft }),
}));
