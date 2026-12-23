import type { Project } from '@/core/project/schema';
import { clipEnd } from '@/core/timeline/timeline';
import { mediaRepository } from '@/services/storage';
import { runJob } from '../audio/workerJob';
import type { VideoJob, VideoResult } from './exportVideo';

export const requestVideo = (job: VideoJob, onProgress: (fraction: number) => void, signal: AbortSignal): Promise<VideoResult> =>
  runJob(new Worker(new URL('./video.worker.ts', import.meta.url), { type: 'module' }), job, {
    onProgress,
    signal,
    fallback: async () => (await import('./exportVideo')).exportVideo,
  });

/** Collects what a video needs. Files outside of its range are only used if they are there, because echoes can come from them. */
export async function filesForVideo({ clips, assets }: Project, range: { start: number; end: number }): Promise<Map<string, Blob>> {
  const files = new Map<string, Blob>();
  const needed = new Map<string, boolean>();
  for (const clip of clips) {
    const inside = clip.start < range.end && clipEnd(clip) > range.start;
    for (const id of [clip.assetId, clip.visual?.imageId]) if (id) needed.set(id, inside || (needed.get(id) ?? false));
  }
  for (const [id, inside] of needed) {
    const file = await mediaRepository.getFile(id);
    if (file) files.set(id, file);
    else if (inside) throw new Error(`“${assets.find((asset) => asset.id === id)?.name ?? 'A file'}” is missing from this device. Replace it in Media first.`);
  }
  return files;
}
