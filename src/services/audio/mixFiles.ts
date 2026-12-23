import { hasSound } from '@/core/timeline/timeline';
import { mediaRepository } from '@/services/storage';
import type { MixSource } from './MixRenderer';

/** Collects the files a part of the mix needs. */
export async function filesFor({ clips }: Pick<MixSource, 'clips'>): Promise<Map<string, Blob>> {
  const files = new Map<string, Blob>();
  for (const id of new Set(clips.filter(hasSound).map((clip) => clip.assetId))) {
    const file = await mediaRepository.getFile(id);
    if (!file) throw new Error('A file is missing from this device. Replace it in Media first.');
    files.set(id, file);
  }
  return files;
}
