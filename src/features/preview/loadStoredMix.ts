import { MixSampler } from '@/services/audio/MixSampler';
import { mediaRepository } from '@/services/storage';
import type { LoadMix } from '@/services/visualizer/Visuals';

/** One for the whole app, so that files stay open between uses. It starts working when a visualizer is first shown. */
const sampler = new MixSampler((assetId) => mediaRepository.getFile(assetId));

export const loadStoredMix: LoadMix = (part) => sampler.sample(part);
