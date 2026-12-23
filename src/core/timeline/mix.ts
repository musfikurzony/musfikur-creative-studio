import type { Track } from './timeline';

export const MIN_VOLUME = -60;
export const MAX_VOLUME = 12;

/** Volume is stored in decibels. The lowest setting is complete silence. */
export const volumeToGain = (volume: number): number => (volume <= MIN_VOLUME ? 0 : 10 ** (volume / 20));

export interface TrackMix {
  gain: number;
  /** -1 is left, 1 is right. */
  pan: number;
}

/** What each track contributes to the sound. While any track is soloed, only soloed tracks are heard. */
export function mixTracks(tracks: readonly Track[]): Map<string, TrackMix> {
  const anySolo = tracks.some((track) => track.kind === 'audio' && track.solo);
  return new Map(
    tracks.map((track) => {
      const heard = !track.muted && (!anySolo || track.solo);
      return [track.id, { gain: heard ? volumeToGain(track.volume) : 0, pan: track.pan }];
    }),
  );
}
