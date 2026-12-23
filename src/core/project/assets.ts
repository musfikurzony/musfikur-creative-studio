import { EditError } from './EditError';
import type { MediaItem } from '../media/schema';
import { sourceLength } from '../timeline/timeline';
import type { Project } from './schema';

type Asset = Project['assets'][number];

/** The copy kept in a project, enough to describe the file even if it goes missing. */
export const toAsset = ({ id, kind, name, mimeType, sizeBytes, duration }: MediaItem): Asset => ({
  id,
  kind,
  name,
  mimeType,
  sizeBytes,
  duration,
});

export function addAssets(project: Project, items: readonly MediaItem[]): Project {
  const present = new Set(project.assets.map((asset) => asset.id));
  const added = items.filter((item) => !present.has(item.id)).map(toAsset);
  return added.length ? { ...project, assets: [...project.assets, ...added] } : project;
}

/** Uses another file in place of a missing one, keeping every edit. */
export function replaceAsset(project: Project, assetId: string, item: MediaItem): Project {
  const old = project.assets.find((asset) => asset.id === assetId);
  if (!old) throw new EditError('This file is no longer part of the project.');
  if (old.kind !== item.kind) throw new EditError(`Choose ${old.kind === 'image' ? 'an image' : `${old.kind === 'audio' ? 'an' : 'a'} ${old.kind} file`} to replace this one.`);
  const needed = project.clips.reduce(
    (end, clip) => (clip.assetId === assetId ? Math.max(end, clip.sourceStart + sourceLength(clip)) : end),
    0,
  );
  // Different encoders round lengths a little differently.
  if (item.duration !== null && needed > item.duration + 100_000) {
    throw new EditError('This file is too short. The timeline uses a later part of the original.');
  }
  const assets = project.assets.filter((asset) => asset.id !== item.id);
  return {
    ...project,
    assets: assets.map((asset) => (asset.id === assetId ? toAsset(item) : asset)),
    clips: project.clips.map((clip) => {
      if (clip.assetId === assetId) return { ...clip, assetId: item.id };
      return clip.visual?.imageId === assetId ? { ...clip, visual: { ...clip.visual, imageId: item.id } } : clip;
    }),
  };
}

/** Refuses when clips still need the file, so the timeline can never point at nothing. */
export function removeAsset(project: Project, assetId: string): Project {
  if (project.clips.some((clip) => clip.visual?.imageId === assetId)) {
    throw new EditError('A visualizer shows this image. Choose another one there first.');
  }
  if (project.clips.some((clip) => clip.assetId === assetId)) {
    throw new EditError('This file is used on the timeline. Remove its clips first.');
  }
  return { ...project, assets: project.assets.filter((asset) => asset.id !== assetId) };
}
