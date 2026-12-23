import { AudioSampleSink, BlobSource, Input, type InputAudioTrack } from 'mediabunny';
import { MEDIA_FORMATS } from '../media/formats';

export interface AudioReader {
  sampleRate: number;
  channelCount: number;
  /** In seconds. */
  duration: number;
  /**
   * Decodes from `startSeconds` onward, a small block at a time, without gaps: the first sample returned
   * is the one at `startSeconds`, and silence stands in for anything missing from the file.
   */
  read(startSeconds: number): AsyncGenerator<Float32Array[], void, undefined>;
  close(): void;
}

export class NoSoundError extends Error {}

/** Thrown in a worker when only the page itself can decode the file. */
export class NeedsPageDecoderError extends Error {}

/** Decoders need a moment to settle after a jump. That part is decoded and thrown away. */
const PREROLL_SECONDS = 0.1;
/** Timestamps in some formats are rounded, so small differences are not real gaps. */
const GAP_TOLERANCE_SECONDS = 0.02;
/** The fallback decodes a whole file into memory, so it needs a limit. */
const FALLBACK_MAX_SECONDS = 15 * 60;

export async function openAudio(file: Blob): Promise<AudioReader> {
  const input = new Input({ source: new BlobSource(file), formats: MEDIA_FORMATS });
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track) throw new NoSoundError('This file has no sound in it.');
    const duration = await input.computeDuration([track]);
    if (await track.canDecode()) return await openStream(input, track, duration);
    input.dispose();
    return await openWhole(file, duration);
  } catch (error) {
    input.dispose();
    throw error;
  }
}

async function openStream(input: Input, track: InputAudioTrack, duration: number): Promise<AudioReader> {
  const sampleRate = await track.getSampleRate();
  const channelCount = await track.getNumberOfChannels();
  const sink = new AudioSampleSink(track);
  return {
    sampleRate,
    channelCount,
    duration,
    close: () => input.dispose(),
    async *read(startSeconds) {
      const tolerance = Math.round(GAP_TOLERANCE_SECONDS * sampleRate);
      /** The next frame the caller expects. */
      let expected = Math.round(startSeconds * sampleRate);
      let continuous = false;
      for await (const sample of sink.samples(Math.max(0, startSeconds - PREROLL_SECONDS))) {
        try {
          let first = Math.round(sample.timestamp * sampleRate);
          if (continuous && Math.abs(first - expected) <= tolerance) first = expected;
          const skip = Math.max(0, expected - first);
          const frameCount = sample.numberOfFrames - skip;
          if (frameCount <= 0) {
            // Still before the start: from here on, count frames instead of trusting rounded timestamps.
            continue;
          }
          if (first > expected) {
            for (let gap = first - expected; gap > 0; gap -= sampleRate) yield silence(channelCount, Math.min(gap, sampleRate));
            expected = first;
          }
          const channels = Array.from({ length: channelCount }, (_, channel) => {
            const data = new Float32Array(frameCount);
            const planeIndex = Math.min(channel, sample.numberOfChannels - 1);
            sample.copyTo(data, { planeIndex, format: 'f32-planar', frameOffset: skip, frameCount });
            return data;
          });
          expected += frameCount;
          continuous = true;
          yield channels;
        } finally {
          sample.close();
        }
      }
    },
  };
}

/** For browsers without WebCodecs audio, such as older versions of Safari. */
async function openWhole(file: Blob, duration: number): Promise<AudioReader> {
  if (typeof OfflineAudioContext === 'undefined') throw new NeedsPageDecoderError();
  if (duration > FALLBACK_MAX_SECONDS) throw new Error('This browser can only play this format up to 15 minutes. Try Chrome or Edge.');
  let buffer: AudioBuffer;
  try {
    buffer = await new OfflineAudioContext(2, 1, 48_000).decodeAudioData(await file.arrayBuffer());
  } catch (cause) {
    throw new Error('This browser can’t decode this file.', { cause });
  }
  const { sampleRate, numberOfChannels: channelCount } = buffer;
  return {
    sampleRate,
    channelCount,
    duration: buffer.duration,
    close: () => undefined,
    async *read(startSeconds) {
      const size = sampleRate;
      for (let frame = Math.round(startSeconds * sampleRate); frame < buffer.length; frame += size) {
        yield Array.from({ length: channelCount }, (_, channel) => buffer.getChannelData(channel).slice(frame, frame + size));
      }
    },
  };
}

const silence = (channels: number, frames: number) => Array.from({ length: channels }, () => new Float32Array(frames));
