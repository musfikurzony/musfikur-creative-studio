import type { ExportJob, ExportResult } from './exportMix';
import { runJob } from './workerJob';

export const requestExport = (job: ExportJob, onProgress: (fraction: number) => void, signal: AbortSignal): Promise<ExportResult> =>
  runJob(new Worker(new URL('./export.worker.ts', import.meta.url), { type: 'module' }), job, {
    onProgress,
    signal,
    fallback: async () => (await import('./exportMix')).exportMix,
  });

/** Formats this browser can only make itself, so they may be missing. */
export async function nativeFormats(sampleRate: number): Promise<{ m4a: boolean; ogg: boolean }> {
  const { canEncodeAudio } = await import('mediabunny');
  const [m4a, ogg] = await Promise.all([
    canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: sampleRate === 44_100 ? 44_100 : 48_000, bitrate: 192_000 }),
    canEncodeAudio('opus', { numberOfChannels: 2, sampleRate: 48_000, bitrate: 128_000 }),
  ]);
  return { m4a, ogg };
}
