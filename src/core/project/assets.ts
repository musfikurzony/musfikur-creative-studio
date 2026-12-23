import type { MediaItem } from '../media/schema';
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

/** Refuses when clips still need the file, so the timeline can never point at nothing. */
export function removeAsset(project: Project, assetId: string): Project {
  if (project.clips.some((clip) => clip.assetId === assetId)) {
    throw new Error('This file is used on the timeline. Remove its clips first.');
  }
  return { ...project, assets: project.assets.filter((asset) => asset.id !== assetId) };
}
