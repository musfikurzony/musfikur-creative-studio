/// <reference lib="webworker" />
import type { WaveformData } from '@/core/audio/waveform';
import { computeWaveform } from './computeWaveform';
import { NeedsPageDecoderError } from '../media/NeedsPageDecoderError';

export type WaveformMessage =
  | { type: 'progress'; fraction: number }
  | { type: 'done'; waveform: WaveformData }
  | { type: 'needs-page' }
  | { type: 'failed'; message: string };

const post = (message: WaveformMessage, transfer: Transferable[] = []) => self.postMessage(message, transfer);

self.onmessage = async ({ data: file }: MessageEvent<Blob>) => {
  try {
    const waveform = await computeWaveform(file, (fraction) => post({ type: 'progress', fraction }));
    post({ type: 'done', waveform }, waveform.peaks.map((peaks) => peaks.buffer));
  } catch (error) {
    if (error instanceof NeedsPageDecoderError) post({ type: 'needs-page' });
    else post({ type: 'failed', message: error instanceof Error ? error.message : 'The sound can’t be read.' });
  }
};
