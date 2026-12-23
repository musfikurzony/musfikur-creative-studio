import { mediaRepository } from '@/services/storage';
import { openPicture, type PictureSource } from '@/services/video/openPicture';
import { resized } from '@/services/video/resized';
import { useMediaStore } from '@/stores/mediaStore';
import { useSmallCopyStore } from '@/stores/smallCopyStore';

/** The original, for pictures that are kept. */
export async function openStoredPicture(assetId: string): Promise<PictureSource> {
  const file = await mediaRepository.getFile(assetId);
  if (!file) throw new Error('The file is missing from this device. Replace it in Media.');
  return openPicture(file);
}

/** What is good enough for the preview: the smaller copy of a large video, if there is one. */
export async function openForPreview(assetId: string): Promise<PictureSource> {
  await useSmallCopyStore.getState().load();
  const { width, height } = useMediaStore.getState().items.find(({ id }) => id === assetId) ?? {};
  if (width && height && useSmallCopyStore.getState().ready.has(assetId)) {
    const copy = await mediaRepository.getSmallCopy(assetId).catch(() => undefined);
    const source = copy && (await openPicture(copy).catch(() => undefined));
    if (source) return resized(source, { width, height });
  }
  return openStoredPicture(assetId);
}
