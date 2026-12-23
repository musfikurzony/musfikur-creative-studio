import type { Project } from '@/core/project/schema';
import { setPicture, type EditResult } from '@/core/timeline/edit';
import { PICTURE_PROPERTIES, type Key } from '@/core/timeline/keys';
import type { Placement } from '@/core/timeline/placement';
import type { Clip } from '@/core/timeline/timeline';
import { applyEdit } from '@/features/timeline/editCommands';
import { usePlaybackStore } from '@/stores/playbackStore';
import { usePreviewStore } from '@/stores/previewStore';

/** Shows a change to a clip in the preview without saving it. */
export const draftClip = (clipId: string, change: Partial<Clip>): void => usePreviewStore.getState().setDraft({ clipId, change });

/** While a picture is dragged, it is where the pointer puts it and not where its keyframes would. */
export const draftPicture = (clip: Clip, picture: Placement): void => draftClip(clip.id, { picture, keys: clip.keys.filter((key: Key) => !(PICTURE_PROPERTIES as readonly string[]).includes(key.property)) });

/** Saves a change that was shown as a draft. The draft stays in view until then, so the picture does not jump back for a moment. */
export async function saveDraft(projectId: string, label: string, recipe: (project: Project) => EditResult): Promise<void> {
  const { draft } = usePreviewStore.getState();
  await applyEdit(projectId, label, recipe);
  // A newer draft has its own save coming.
  if (usePreviewStore.getState().draft === draft) usePreviewStore.getState().setDraft(undefined);
}

export function placeClip(projectId: string, clipId: string, label: string, change: (before: Placement) => Partial<Placement>): Promise<void> {
  const playhead = usePlaybackStore.getState().getPosition();
  return saveDraft(projectId, label, (project) => setPicture(project, clipId, change, playhead));
}
