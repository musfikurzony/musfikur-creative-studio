import type { MediaKind } from '@/core/media/schema';
import { importMedia } from '@/features/media/importMedia';
import { dropAt } from '@/core/timeline/edit';
import { clipEnd } from '@/core/timeline/timeline';
import { useEditorStore } from '@/stores/editorStore';
import { errorMessage } from '@/stores/errorMessage';
import { useMediaStore } from '@/stores/mediaStore';
import { notify } from '@/stores/notificationStore';
import { useProjectStore } from '@/stores/projectStore';
import { applyEdit } from './editCommands';

/** Names a file of the project while it is dragged from the list. */
export const DRAGGED_ASSET = 'application/x-mcs-asset';

/** Unknown files are assumed to have sound. If not, they are simply silent. */
export const hasSound = (assetId: string): boolean => useMediaStore.getState().items.find((item) => item.id === assetId)?.audioCodec !== null;

/** Adds a file after everything else on its track, and selects it. */
export async function addToEnd(projectId: string, asset: { id: string; kind: MediaKind }, soundOnly: boolean): Promise<boolean> {
  const { addAudioClip, addPicture } = useProjectStore.getState();
  const { trackId, selectClip } = useEditorStore.getState();
  try {
    const clipId = await (soundOnly || asset.kind === 'audio' ? addAudioClip(projectId, asset.id, trackId) : addPicture(projectId, asset.id, trackId, hasSound(asset.id)));
    const { current } = useProjectStore.getState();
    const clip = current.status === 'ready' ? current.project.clips.find((c) => c.id === clipId) : undefined;
    selectClip(clipId, clip?.trackId);
    return true;
  } catch (error) {
    notify({ tone: 'error', title: soundOnly ? 'The sound wasn’t added' : 'The file wasn’t added', detail: errorMessage(error) });
    return false;
  }
}

interface Spot {
  start: number;
  /** The track it was dropped on, if any. */
  trackId: string | undefined;
}

/** Puts a file of the project where it was dropped. Returns where the next one goes. */
export async function dropAsset(projectId: string, assetId: string, spot: Spot, soundOnly: boolean): Promise<Spot> {
  let next = spot;
  await applyEdit(projectId, 'Add clip', (project) => {
    const result = dropAt(project, assetId, spot.start, spot.trackId, { soundOnly, withSound: hasSound(assetId) });
    const clip = result.project.clips.find((c) => c.id === result.selectClip);
    if (clip) next = { start: clipEnd(clip), trackId: clip.trackId };
    return result;
  });
  return next;
}

/** Imports files from the computer and puts them on the timeline, one after another. Without a spot they go to the end. */
export async function dropFiles(projectId: string, files: readonly File[], spot: Spot | undefined, soundOnly: boolean): Promise<void> {
  let next = spot;
  await importMedia(files, projectId, async (item) => {
    if (soundOnly && (item.kind === 'image' || item.audioCodec === null)) return;
    if (next) next = await dropAsset(projectId, item.id, next, soundOnly);
    else await addToEnd(projectId, item, soundOnly);
  });
}
