import type { MixJob, MixReport } from './analyzeMix';
import { runJob } from './workerJob';

export const requestAnalysis = (job: MixJob, onProgress: (fraction: number) => void, signal: AbortSignal): Promise<MixReport> =>
  runJob(new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' }), job, {
    onProgress,
    signal,
    fallback: async () => (await import('./analyzeMix')).analyzeMix,
  });
