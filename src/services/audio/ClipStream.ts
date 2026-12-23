import { StreamResampler, WARM_UP } from '@/core/audio/resampler';
import { TimeStretcher } from '@/core/audio/TimeStretcher';
import { VarispeedResampler } from '@/core/audio/VarispeedResampler';
import { dbToGain } from '@/core/dsp/types';
import { fadeGain } from '@/core/timeline/fade';
import { curveOf } from '@/core/timeline/keys';
import { sourceLength, type Clip } from '@/core/timeline/timeline';
import type { AudioReader } from './openAudio';

/** Long enough to keep scheduling cheap, short enough to start quickly. */
const BLOCK_SECONDS = 0.25;
/** Reversed sound is decoded forwards a piece at a time, and each piece is turned around. */
const REVERSE_CHUNK_SECONDS = 1;

type Source = Pick<Clip, 'duration' | 'sourceStart' | 'fadeIn' | 'fadeOut' | 'reversed' | 'gain' | 'speed' | 'keepPitch' | 'pitch' | 'keys'>;
type Channels = Float32Array[];

/** A clip as it sounds: converted to the output's sample rate and its own speed and pitch, turned around, faded, and cut into equal blocks. */
export class ClipStream {
  private readonly blocks: AsyncGenerator<Channels, void, undefined>;

  /** `offsetSeconds` is how far into the clip the first of the `frames` lies. */
  constructor(reader: AudioReader, clip: Source, offsetSeconds: number, frames: number, outputRate: number) {
    this.blocks = generate(reader, clip, offsetSeconds, frames, outputRate);
  }

  async next(): Promise<Channels | undefined> {
    const { value, done } = await this.blocks.next();
    return done ? undefined : (value as Channels);
  }

  /** Stops decoding and releases the decoder. */
  async cancel(): Promise<void> {
    await this.blocks.return();
  }
}

async function* generate(reader: AudioReader, clip: Source, offsetSeconds: number, frames: number, outputRate: number) {
  if (frames <= 0) return;
  // Reading starts a little early and the exact position is handed to the resampler. This way a clip that
  // was split sounds identical to the whole one, down to fractions of a sample.
  // Reading the file faster raises the pitch. Any difference with the wanted speed is made up by stretching.
  const pitchRatio = (clip.keepPitch ? 1 : clip.speed) * 2 ** (clip.pitch / 12);
  const stretch = clip.speed / pitchRatio;
  const step = (reader.sampleRate * pitchRatio) / outputRate;
  const warmUp = Math.max(WARM_UP, VarispeedResampler.reach(step) + 1);
  let input: AsyncGenerator<Channels, void, undefined>;
  let skip: number;
  if (clip.reversed) {
    const position = ((clip.sourceStart + sourceLength(clip)) / 1e6 - offsetSeconds * clip.speed) * reader.sampleRate;
    const first = Math.ceil(position) + warmUp;
    skip = first - position;
    input = readBackwards(reader, first);
  } else {
    const position = Math.max(0, (clip.sourceStart / 1e6 + offsetSeconds * clip.speed) * reader.sampleRate);
    const first = Math.max(0, Math.floor(position) - warmUp);
    skip = position - first;
    input = reader.read(first / reader.sampleRate);
  }

  const resampler =
    pitchRatio === 1
      ? new StreamResampler(reader.sampleRate, outputRate, reader.channelCount, skip)
      : new VarispeedResampler(step, reader.channelCount, skip);
  const stretcher = Math.abs(stretch - 1) < 1e-9 ? undefined : new TimeStretcher(stretch, reader.channelCount, outputRate);
  const convert = (samples: Channels) => {
    const converted = resampler.process(samples);
    return stretcher ? stretcher.process(converted) : converted;
  };
  const size = Math.round(BLOCK_SECONDS * outputRate);
  const newBlock = () => Array.from({ length: reader.channelCount }, () => new Float32Array(size));
  let block = newBlock();
  let filled = 0;
  let done = 0;

  const finishBlock = () => {
    const result = filled === size ? block : block.map((channel) => channel.subarray(0, filled));
    applyFades(result, clip, offsetSeconds + (done - filled) / outputRate, outputRate);
    block = newBlock();
    filled = 0;
    return result;
  };

  function* pack(output: Channels) {
    const length = Math.min(output[0]?.length ?? 0, frames - done);
    for (let offset = 0; offset < length; ) {
      const count = Math.min(length - offset, size - filled);
      block.forEach((target, channel) => target.set((output[channel] as Float32Array).subarray(offset, offset + count), filled));
      offset += count;
      filled += count;
      done += count;
      if (filled === size) yield finishBlock();
    }
  }

  for await (const samples of input) {
    yield* pack(convert(samples));
    if (done === frames) break;
  }
  // The end of the file: silence pushes out what is still being worked on.
  for (let left = 2 * warmUp + (stretcher ? stretcher.extra * step + 0.1 * reader.sampleRate : 0); done < frames && left > 0; left -= 4096) {
    yield* pack(convert(Array.from({ length: reader.channelCount }, () => new Float32Array(4096))));
  }
  if (filled > 0) yield finishBlock();
}

/** Yields samples from `first` down to 0. Those past the end of the file are silent. */
async function* readBackwards(reader: AudioReader, first: number): AsyncGenerator<Channels, void, undefined> {
  const size = Math.round(REVERSE_CHUNK_SECONDS * reader.sampleRate);
  for (let end = first + 1; end > 0; end -= size) {
    const start = Math.max(0, end - size);
    const chunk = Array.from({ length: reader.channelCount }, () => new Float32Array(end - start));
    let filled = 0;
    for await (const block of reader.read(start / reader.sampleRate)) {
      const count = Math.min(block[0]?.length ?? 0, end - start - filled);
      chunk.forEach((target, channel) => target.set((block[channel] as Float32Array).subarray(0, count), filled));
      filled += count;
      if (filled === end - start) break;
    }
    for (const channel of chunk) channel.reverse();
    yield chunk;
  }
}

function applyFades(block: Channels, clip: Source, startSeconds: number, rate: number) {
  const start = startSeconds * 1e6;
  const end = start + ((block[0]?.length ?? 0) / rate) * 1e6;
  const level = dbToGain(clip.gain);
  const volume = curveOf(clip.keys, 'gain');
  if (volume) {
    const step = 1e6 / rate;
    for (const channel of block) {
      for (let i = 0; i < channel.length; i++) {
        const time = Math.max(0, start + i * step);
        channel[i] = (channel[i] as number) * dbToGain(volume(time)) * fadeGain(clip, time);
      }
    }
    return;
  }
  if (level === 1 && start >= clip.fadeIn && end <= clip.duration - clip.fadeOut) return;
  const step = 1e6 / rate;
  for (const channel of block) {
    for (let i = 0; i < channel.length; i++) channel[i] = (channel[i] as number) * level * fadeGain(clip, Math.max(0, start + i * step));
  }
}
