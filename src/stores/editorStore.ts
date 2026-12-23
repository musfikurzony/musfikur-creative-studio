import { create } from 'zustand';
import type { Clipboard, TimeRange } from '@/core/timeline/edit';

interface EditorState {
  /** Either a clip or a stretch of time is selected, never both. */
  clipId: string | undefined;
  range: TimeRange | undefined;
  /** The track that new and pasted sounds go to, and that a time selection belongs to. */
  trackId: string | undefined;
  /** Kept when switching projects, so sounds can be copied from one to another. */
  clipboard: Clipboard | undefined;
  /** Leaving out the track keeps the current one. */
  selectClip(clipId: string | undefined, trackId?: string): void;
  selectRange(range: TimeRange | undefined, trackId?: string): void;
  selectTrack(trackId: string): void;
  setClipboard(clipboard: Clipboard): void;
}

/** What the user has selected and copied. None of it is part of the project. */
export const useEditorStore = create<EditorState>()((set) => ({
  clipId: undefined,
  range: undefined,
  trackId: undefined,
  clipboard: undefined,
  selectClip: (clipId, trackId) => set((state) => ({ clipId, range: undefined, trackId: trackId ?? state.trackId })),
  selectRange: (range, trackId) => set((state) => ({ range, clipId: undefined, trackId: trackId ?? state.trackId })),
  // A selection on another track would be misleading.
  selectTrack: (trackId) => set((state) => (state.trackId === trackId ? {} : { trackId, clipId: undefined, range: undefined })),
  setClipboard: (clipboard) => set({ clipboard }),
}));
