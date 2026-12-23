import { NeedsPageDecoderError } from '../media/NeedsPageDecoderError';

/** How a long job in a worker talks to the page. */
export type JobMessage<Result> =
  | { type: 'progress'; fraction: number }
  | { type: 'done'; result: Result }
  | { type: 'needs-page' }
  | { type: 'failed'; message: string };

type Work<Input, Result> = (input: Input, onProgress: (fraction: number) => void) => Promise<Result>;

/** Runs in the worker. */
export function serveJob<Input, Result>(work: Work<Input, Result>): void {
  const post = (message: JobMessage<Result>) => self.postMessage(message);
  self.onmessage = async ({ data }: MessageEvent<Input>) => {
    try {
      post({ type: 'done', result: await work(data, (fraction) => post({ type: 'progress', fraction })) });
    } catch (error) {
      if (error instanceof NeedsPageDecoderError) post({ type: 'needs-page' });
      else post({ type: 'failed', message: error instanceof Error ? error.message : 'This file can’t be read.' });
    }
  };
}

/**
 * Runs in the page. `fallback` does the same work on the page, for browsers that can only decode sound there.
 * Stopping rejects with the signal's reason.
 */
export function runJob<Input, Result>(
  worker: Worker,
  input: Input,
  { onProgress, signal, fallback }: { onProgress(fraction: number): void; signal: AbortSignal; fallback(): Promise<Work<Input, Result>> },
): Promise<Result> {
  return new Promise((resolve, reject) => {
    const stop = () => {
      worker.terminate();
      reject(signal.reason);
    };
    if (signal.aborted) return stop();
    signal.addEventListener('abort', stop, { once: true });
    worker.onmessage = ({ data }: MessageEvent<JobMessage<Result>>) => {
      if (data.type === 'progress') return onProgress(data.fraction);
      worker.terminate();
      if (data.type === 'done') resolve(data.result);
      else if (data.type === 'failed') reject(new Error(data.message));
      else {
        const report = (fraction: number) => {
          // The only way to stop work that runs on the page.
          signal.throwIfAborted();
          onProgress(fraction);
        };
        fallback()
          .then((work) => work(input, report))
          .then(resolve, reject);
      }
    };
    worker.onerror = (event) => {
      event.preventDefault();
      worker.terminate();
      reject(new Error('The work stopped unexpectedly. Reload the page and try again.'));
    };
    worker.postMessage(input);
  });
}
