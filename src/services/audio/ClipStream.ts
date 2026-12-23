import { StreamResampler } from '@/core/audio/resampler';
import type { AudioReader } from './openAudio';

/** Long enough to keep scheduling cheap, short enough to start quickly. */
const BLOCK_SECONDS = 0.25;

/** Part of a sound, converted to the output's sample rate and cut into equal blocks. */
export class ClipStream {
  private readonly blocks: AsyncGenerator<Float32Array[], void, undefined>;

  constructor(reader: AudioReader, startSeconds: number, frames: number, outputRate: number) {
    this.blocks = generate(reader, startSeconds, frames, outputRate);
  }

  async next(): Promise<Float32Array[] | undefined> {
    const { value, done } = await this.blocks.next();
    return done ? undefined : (value as Float32Array[]);
  }

  /** Stops decoding and releases the decoder. */
  async cancel(): Promise<void> {
    await this.blocks.return();
  }
}

async function* generate(reader: AudioReader, startSeconds: number, frames: number, outputRate: number) {
  const resampler = new StreamResampler(reader.sampleRate, outputRate, reader.channelCount);
  const size = Math.round(BLOCK_SECONDS * outputRate);
  const newBlock = () => Array.from({ length: reader.channelCount }, () => new Float32Array(size));
  let block = newBlock();
  let filled = 0;
  let remaining = frames;

  function* pack(input: Float32Array[]) {
    const length = Math.min(input[0]?.length ?? 0, remaining);
    remaining -= length;
    for (let offset = 0; offset < length; ) {
      const count = Math.min(length - offset, size - filled);
      block.forEach((target, channel) => target.set((input[channel] as Float32Array).subarray(offset, offset + count), filled));
      offset += count;
      filled += count;
      if (filled === size) {
        yield block;
        block = newBlock();
        filled = 0;
      }
    }
  }

  for await (const input of reader.read(startSeconds)) {
    yield* pack(resampler.process(input));
    if (remaining === 0) break;
  }
  if (remaining > 0) yield* pack(resampler.flush());
  if (filled > 0) yield block.map((channel) => channel.subarray(0, filled));
}
