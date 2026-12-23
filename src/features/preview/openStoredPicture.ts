import { mediaRepository } from '@/services/storage';
import { openPicture, type PictureSource } from '@/services/video/openPicture';

export async function openStoredPicture(assetId: string): Promise<PictureSource> {
  const file = await mediaRepository.getFile(assetId);
  if (!file) throw new Error('The file is missing from this device. Replace it in Media.');
  return openPicture(file);
}
