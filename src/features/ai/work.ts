import type { Project } from '@/core/project/schema';
import type { EditResult } from '@/core/timeline/edit';
import { clipEnd, hasSound, sourceLength, type Clip, type Track } from '@/core/timeline/timeline';
import { shownTracks, tracksOf } from '@/core/timeline/tracks';
import { formatTimecode } from '@/core/time/format';
import { micros } from '@/core/time/micros';
import { mediaRepository } from '@/services/storage';
import { useProjectStore } from '@/stores/projectStore';

/** Changes the project as one step that can be undone. Errors go to the caller, which shows them next to the helper. */
export async function change<Result extends EditResult>(projectId: string, label: string, recipe: (project: Project) => Result): Promise<Result> {
  let result: Result | undefined;
  await useProjectStore.getState().edit(projectId, label, (project) => (result = recipe(project)).project);
  return result as Result;
}

export async function fileOf(clip: Clip): Promise<Blob> {
  const file = clip.assetId === null ? undefined : await mediaRepository.getFile(clip.assetId);
  if (!file) throw new Error('The file of this clip is missing from this device. Replace it in Media first.');
  return file;
}

/** The part of the file that a clip uses, in seconds. */
export const usedPart = (clip: Clip) => ({ from: clip.sourceStart / 1e6, to: (clip.sourceStart + sourceLength(clip)) / 1e6 });

export const tracksWithSound = (project: Project): Track[] =>
  shownTracks(project).filter((track) => project.clips.some((clip) => clip.trackId === track.id && hasSound(clip)));

/** Clips that show a file, with a name to choose them by. */
export function pictureClips(project: Project, wanted: (clip: Clip) => boolean): (readonly [id: string, label: string])[] {
  const names = new Map(project.assets.map((asset) => [asset.id, asset.name]));
  const tracks = tracksOf(project, 'video');
  return project.clips
    .filter((clip) => clip.assetId !== null && tracks.some((track) => track.id === clip.trackId) && wanted(clip))
    .sort((a, b) => a.start - b.start)
    .map((clip) => [clip.id, `${names.get(clip.assetId as string) ?? 'Missing file'} (${formatTimecode(micros(clip.start), 1)} to ${formatTimecode(clipEnd(clip), 1)})`] as const);
}

export const count = (number: number, one: string, many = `${one}s`): string => `${number} ${number === 1 ? one : many}`;
