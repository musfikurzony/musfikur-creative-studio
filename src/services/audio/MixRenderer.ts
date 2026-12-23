import { chainLatency, EffectChain, isHeard } from '@/core/dsp/EffectChain';
import type { Project } from '@/core/project/schema';
import { audibleClips } from '@/core/timeline/edit';
import { MASTER } from '@/core/timeline/effects';
import { mixTracks, panStereo } from '@/core/timeline/mix';
import { clipEnd, hasSound, type Clip } from '@/core/timeline/timeline';
import { ClipStream } from './ClipStream';
import { NoSoundError, type AudioReader } from './openAudio';

export type MixSource = Pick<Project, 'tracks' | 'clips' | 'effects'>;

const BLOCK = 4096;
/** Rendering starts this much early, so that echoes of what came before are there from the first moment. */
const RUN_UP_SECONDS = 3;

/**
 * Produces the mix as stereo blocks, a little at a time, so its length does not matter for memory.
 * It uses the same clip streams, effects and mixing rules as live playback, so files sound the same.
 */
export async function* renderMix(
  source: MixSource,
  range: { start: number; end: number },
  sampleRate: number,
  openReader: (assetId: string) => Promise<AudioReader>,
): AsyncGenerator<[Float32Array, Float32Array], void, undefined> {
  const mix = mixTracks(source.tracks);
  const effectsOf = (id: string) => source.effects.filter((effect) => effect.targetId === id && isHeard(effect));
  const frameAt = (time: number) => Math.round((time / 1e6) * sampleRate);
  const [first, end] = [frameAt(range.start), frameAt(range.end)];
  const hasEffects = source.effects.some(isHeard);
  const origin = hasEffects ? Math.max(0, first - RUN_UP_SECONDS * sampleRate) : first;

  const clips = audibleClips(source);
  const tracks = source.tracks
    .filter((track) => (mix.get(track.id)?.gain ?? 0) > 0)
    .map((track) => ({
      ...(mix.get(track.id) ?? { gain: 1, pan: 0 }),
      latency: chainLatency(effectsOf(track.id), sampleRate),
      effects: effectsOf(track.id),
      voices: clips.filter((clip) => clip.trackId === track.id && hasSound(clip)).map((clip) => ({ clip, voice: undefined as Voice | undefined })),
    }));
  const latest = Math.max(0, ...tracks.map((track) => track.latency));
  const chains = tracks.map((track) => {
    const chain = new EffectChain(sampleRate, latest - track.latency);
    chain.update(track.effects);
    return chain;
  });
  const master = new EffectChain(sampleRate);
  master.update(effectsOf(MASTER));
  const latency = latest + chainLatency(effectsOf(MASTER), sampleRate);

  const readers = new Map<string, Promise<AudioReader | undefined>>();
  /** Undefined for a video without sound. */
  const readerFor = (assetId: string) => {
    let reader = readers.get(assetId);
    if (!reader) {
      reader = openReader(assetId).catch((error: unknown) => {
        if (error instanceof NoSoundError) return undefined;
        throw error;
      });
      readers.set(assetId, reader);
    }
    return reader;
  };

  try {
    /** `at` is the time on the timeline of what goes in. What comes out is `latency` earlier. */
    for (let at = origin; at - latency < end; at += BLOCK) {
      const sum = [new Float32Array(BLOCK), new Float32Array(BLOCK)] as const;
      for (const [index, track] of tracks.entries()) {
        const [left, right] = [new Float32Array(BLOCK), new Float32Array(BLOCK)];
        for (const slot of track.voices) {
          const [from, to] = [frameAt(slot.clip.start), frameAt(clipEnd(slot.clip))];
          if (to <= at || from >= at + BLOCK) continue;
          if (!slot.voice) {
            const start = Math.max(from, at);
            const reader = await readerFor(slot.clip.assetId as string);
            if (!reader) continue;
            slot.voice = new Voice(reader, slot.clip, start, to, sampleRate);
          }
          await slot.voice.addTo(left, right, at);
          if (to <= at + BLOCK) await slot.voice.stop();
        }
        chains[index]?.process(left, right);
        panStereo(left, right, track.pan, track.gain);
        for (let i = 0; i < BLOCK; i++) {
          sum[0][i] = (sum[0][i] as number) + (left[i] as number);
          sum[1][i] = (sum[1][i] as number) + (right[i] as number);
        }
      }
      master.process(sum[0], sum[1]);
      const skip = Math.max(0, first + latency - at);
      const stop = Math.min(BLOCK, end + latency - at);
      if (stop > skip) yield [sum[0].slice(skip, stop), sum[1].slice(skip, stop)];
    }
  } finally {
    await Promise.all(tracks.flatMap((track) => track.voices.map(({ voice }) => voice?.stop())));
    for (const reader of readers.values()) reader.then((r) => r?.close()).catch(() => undefined);
  }
}

/** One clip being read, in step with the blocks of the mix. */
class Voice {
  private readonly stream: ClipStream;
  private position: number;
  private block: Float32Array[] | undefined;
  private used = 0;

  constructor(reader: AudioReader, clip: Clip, start: number, end: number, sampleRate: number) {
    this.position = start;
    this.stream = new ClipStream(reader, clip, start / sampleRate - clip.start / 1e6, end - start, sampleRate);
  }

  async addTo(left: Float32Array, right: Float32Array, at: number): Promise<void> {
    let index = this.position - at;
    while (index < left.length) {
      if (!this.block || this.used >= (this.block[0]?.length ?? 0)) {
        this.block = await this.stream.next();
        this.used = 0;
        if (!this.block) break;
      }
      const [l, r = l] = this.block;
      if (!l || !r) break;
      const count = Math.min(l.length - this.used, left.length - index);
      for (let i = 0; i < count; i++) {
        left[index + i] = (left[index + i] as number) + (l[this.used + i] as number);
        right[index + i] = (right[index + i] as number) + (r[this.used + i] as number);
      }
      this.used += count;
      index += count;
      this.position += count;
    }
  }

  stop(): Promise<void> {
    return this.stream.cancel();
  }
}
