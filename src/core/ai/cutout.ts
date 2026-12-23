import { EditError } from '../project/EditError';
import type { Project } from '../project/schema';
import { detachSound, requireClip, updateClip, type EditResult } from '../timeline/edit';
import { hasSound } from '../timeline/timeline';
import { micros } from '../time/micros';

/** Shows a cut-out picture in place of the original one. It has no sound, so the sound of a video moves to a track of its own. */
export function showCutout(source: Project, clipId: string, assetId: string): EditResult {
  const clip = requireClip(source, clipId);
  if (!source.assets.some((asset) => asset.id === assetId)) throw new EditError('The new picture is not part of the project.');
  const { project } = hasSound(clip) ? detachSound(source, clipId) : { project: source };
  // The new file holds only the part of the old one that is used.
  return { project: updateClip(project, clipId, (c) => ({ ...c, assetId, sourceStart: micros(0), muted: true })), selectClip: clipId };
}
