import { Filmstrip } from '@/services/video/Filmstrip';
import { mediaRepository } from '@/services/storage';

export const filmstrip = new Filmstrip(async (assetId) => (await mediaRepository.getSmallCopy(assetId).catch(() => undefined)) ?? mediaRepository.getFile(assetId));
