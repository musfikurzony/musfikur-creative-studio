import type { WaveformData } from '@/core/audio/waveform';
import type { WaveformMessage } from './waveform.worker';

/** Reads the whole sound in a worker. Falls back to the page where the browser leaves no other way. */
export function requestWaveform(file: Blob, onProgress: (fraction: number) => void): Promise<WaveformData> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./waveform.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<WaveformMessage>) => {
      if (data.type === 'progress') {
        onProgress(data.fraction);
        return;
      }
      worker.terminate();
      if (data.type === 'done') resolve(data.waveform);
      else if (data.type === 'failed') reject(new Error(data.message));
      else
        import('./computeWaveform')
          .then(({ computeWaveform }) => computeWaveform(file, onProgress))
          .then(resolve, reject);
    };
    worker.onerror = (event) => {
      event.preventDefault();
      worker.terminate();
      reject(new Error('The sound reader stopped working. Reload the page and try again.'));
    };
    worker.postMessage(file);
  });
}
