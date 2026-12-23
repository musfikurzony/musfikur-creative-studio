import { Filmstrip } from '@/services/video/Filmstrip';
import { mediaRepository } from '@/services/storage';

export const filmstrip = new Filmstrip((assetId) => mediaRepository.getFile(assetId));
