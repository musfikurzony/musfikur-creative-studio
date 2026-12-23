import { runJob } from '../audio/workerJob';
import type { SmallCopyJob } from './smallCopy';

/** `pause` holds the work or lets it go on. */
export function requestSmallCopy(file: Blob, onProgress: (fraction: number) => void, signal: AbortSignal): { result: Promise<Blob>; pause(paused: boolean): void } {
  const { port1, port2 } = new MessageChannel();
  const job: SmallCopyJob = { file, pause: port2 };
  const result = runJob<SmallCopyJob, Blob>(new Worker(new URL('./smallCopy.worker.ts', import.meta.url), { type: 'module' }), job, {
    onProgress,
    signal,
    // On the page it would disturb more than it helps.
    fallback: () => Promise.reject(new Error('This browser can’t make smaller copies.')),
    transfer: [port2],
  });
  return { result: result.finally(() => port1.close()), pause: (paused) => port1.postMessage(paused) };
}
