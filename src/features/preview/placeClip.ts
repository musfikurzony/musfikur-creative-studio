import { setPicture } from '@/core/timeline/edit';
import type { Placement } from '@/core/timeline/placement';
import { applyEdit } from '@/features/timeline/editCommands';
import { usePreviewStore } from '@/stores/previewStore';

/** Saves a placement. A draft stays in view until then, so the picture does not jump back for a moment. */
export async function placeClip(projectId: string, clipId: string, label: string, change: (before: Placement) => Partial<Placement>): Promise<void> {
  const { draft } = usePreviewStore.getState();
  await applyEdit(projectId, label, (project) => setPicture(project, clipId, change));
  // A newer draft has its own save coming.
  if (usePreviewStore.getState().draft === draft) usePreviewStore.getState().setDraft(undefined);
}
