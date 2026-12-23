import type { ProbeFailure, ProbeResponse, ProbeResult } from './protocol';

const MESSAGES: Record<ProbeFailure, string> = {
  empty: 'This file is empty.',
  unsupported: 'This isn’t an audio, video or image format the app can use.',
  unreadable: 'This file is damaged or can’t be read.',
};

export type ProbeMedia = (file: Blob, signal: AbortSignal) => Promise<ProbeResult>;

/**
 * Reads a file in a background worker, so the interface never freezes.
 * Each file gets its own worker: cancelling simply stops it, and all its memory is released.
 */
export const probeMedia: ProbeMedia = (file, signal) =>
  new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const worker = new Worker(new URL('./mediaProbe.worker.ts', import.meta.url), { type: 'module' });
    const finish = (settle: () => void) => {
      signal.removeEventListener('abort', abort);
      worker.terminate();
      settle();
    };
    const abort = () => finish(() => reject(signal.reason as Error));
    signal.addEventListener('abort', abort);
    worker.onmessage = ({ data }: MessageEvent<ProbeResponse>) =>
      finish(() => (data.ok ? resolve(data.result) : reject(new Error(MESSAGES[data.reason]))));
    worker.onerror = (event) => {
      event.preventDefault();
      finish(() => reject(new Error('The file reader stopped working. Reload the page and try again.')));
    };
    worker.postMessage(file);
  });
