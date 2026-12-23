import { create } from 'zustand';
import { buildWaveform, type Waveform } from '@/core/audio/waveform';
import { requestWaveform } from '@/services/audio/requestWaveform';
import { mediaRepository } from '@/services/storage';
import { errorMessage } from './errorMessage';

export type WaveformEntry =
  | { status: 'loading'; progress: number }
  | { status: 'ready'; waveform: Waveform }
  | { status: 'failed'; message: string };

interface WaveformState {
  waveforms: Partial<Record<string, WaveformEntry>>;
  /** Loads a saved waveform, or makes and saves one. Safe to call repeatedly. */
  load(assetId: string): void;
  /** Frees the memory. Waveforms stay saved on the device. */
  clear(): void;
}

export const useWaveformStore = create<WaveformState>()((set, get) => {
  // One at a time: each one decodes a whole file.
  let queue: Promise<void> = Promise.resolve();

  async function loadOne(assetId: string) {
    const isWanted = () => get().waveforms[assetId] !== undefined;
    const update = (entry: WaveformEntry) => {
      if (isWanted()) set(({ waveforms }) => ({ waveforms: { ...waveforms, [assetId]: entry } }));
    };
    if (!isWanted()) return;
    try {
      let data = await mediaRepository.getWaveform(assetId);
      if (!data) {
        const file = await mediaRepository.getFile(assetId);
        if (!file) throw new Error('Missing from this device');
        data = await requestWaveform(file, (progress) => update({ status: 'loading', progress }));
        // Only a cache, so a full disk should not hide the waveform we have.
        await mediaRepository.saveWaveform(assetId, data).catch((error: unknown) => console.warn('Waveform not saved', error));
      }
      update({ status: 'ready', waveform: buildWaveform(data) });
    } catch (error) {
      update({ status: 'failed', message: errorMessage(error) });
    }
  }

  return {
    waveforms: {},
    load(assetId) {
      if (get().waveforms[assetId]) return;
      set(({ waveforms }) => ({ waveforms: { ...waveforms, [assetId]: { status: 'loading', progress: 0 } } }));
      queue = queue.then(() => loadOne(assetId));
    },
    clear: () => set({ waveforms: {} }),
  };
});
