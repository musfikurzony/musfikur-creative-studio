import { create } from 'zustand';
import type { Clipboard, TimeRange } from '@/core/timeline/edit';

interface EditorState {
  /** Either a clip or a stretch of time is selected, never both. */
  clipId: string | undefined;
  range: TimeRange | undefined;
  /** Kept when switching projects, so sounds can be copied from one to another. */
  clipboard: Clipboard | undefined;
  selectClip(clipId: string | undefined): void;
  selectRange(range: TimeRange | undefined): void;
  setClipboard(clipboard: Clipboard): void;
}

/** What the user has selected and copied. None of it is part of the project. */
export const useEditorStore = create<EditorState>()((set) => ({
  clipId: undefined,
  range: undefined,
  clipboard: undefined,
  selectClip: (clipId) => set({ clipId, range: undefined }),
  selectRange: (range) => set({ range, clipId: undefined }),
  setClipboard: (clipboard) => set({ clipboard }),
}));
