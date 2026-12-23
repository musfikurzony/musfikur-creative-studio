import { create } from 'zustand';
import { mixTracks } from '@/core/timeline/mix';
import type { Effect } from '@/core/timeline/effects';
import type { Clip, Track } from '@/core/timeline/timeline';
import type { Micros } from '@/core/time/micros';
import type { Levels } from '@/services/audio/LevelMeter';
import { PlaybackEngine, type PlaybackStatus } from '@/services/audio/PlaybackEngine';
import { mediaRepository } from '@/services/storage';
import { errorMessage } from './errorMessage';
import { notify } from './notificationStore';

interface PlaybackState {
  status: PlaybackStatus;
  /** Changes with every jump, so the screen knows to look at the position again. */
  jumps: number;
  setClips(clips: readonly Clip[]): void;
  /** Applies volume, pan, mute and solo at once. Also used to hear a slider while it is dragged. */
  setTracks(tracks: readonly Track[]): void;
  /** Also used to hear a slider while it is dragged. */
  setEffects(effects: readonly Effect[], tracks: readonly Track[]): void;
  /** Read this on every animation frame, like the position. */
  getLevels(): Levels | undefined;
  play(): Promise<void>;
  toggle(): void;
  pause(): void;
  seek(position: Micros): void;
  /** Read this on every animation frame. It is not state, so nothing re-renders. */
  getPosition(): Micros;
  /** While the playhead is dragged, the picture follows it but the sound does not. */
  setScrub(position: Micros | undefined): void;
  getScrub(): Micros | undefined;
  dispose(): void;
}

/** One engine for the whole app. The recorder shares its audio clock. */
export const engine: PlaybackEngine = new PlaybackEngine(
  async (assetId) => {
    const file = await mediaRepository.getFile(assetId);
    if (!file) throw new Error('The file is missing from this device.');
    // Loaded on first use, because the decoder is large.
    const { openAudio } = await import('@/services/audio/openAudio');
    return openAudio(file);
  },
  {
    onStatus: (status) => usePlaybackStore.setState({ status }),
    onClipError: (_clip, error) =>
      notify({
        tone: 'error',
        title: 'A clip can’t be played',
        detail: errorMessage(error),
      }),
  },
);

export const usePlaybackStore = create<PlaybackState>()((set, get) => {
  let scrub: Micros | undefined;
  return {
    status: 'stopped',
    jumps: 0,
    setClips: (clips) => engine.setClips(clips),
    setTracks: (tracks) => engine.setMix(mixTracks(tracks)),
    setEffects: (effects, tracks) =>
      engine.setEffects(
        effects,
        tracks.map((track) => track.id),
      ),
    getLevels: () => engine.getLevels(),
    play: () => engine.play(),
    toggle: () => {
      if (get().status === 'stopped') {
        engine.play().catch((error: unknown) => {
          engine.pause();
          notify({
            tone: 'error',
            title: 'Playback didn’t start',
            detail: errorMessage(error),
          });
        });
      } else engine.pause();
    },
    pause: () => engine.pause(),
    seek: (position) => {
      engine.seek(position);
      set(({ jumps }) => ({ jumps: jumps + 1 }));
    },
    getPosition: () => engine.getPosition(),
    setScrub: (position) => void (scrub = position),
    getScrub: () => scrub,
    dispose: () => {
      scrub = undefined;
      engine.dispose();
    },
  };
});
