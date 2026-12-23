import { WaveformBuilder, type WaveformData } from '@/core/audio/waveform';
import { openAudio } from './openAudio';

/** Two lanes are drawn at most. Surround sound shows its front left and right. */
const MAX_CHANNELS = 2;

export async function computeWaveform(file: Blob, onProgress: (fraction: number) => void): Promise<WaveformData> {
  const reader = await openAudio(file);
  try {
    const channels = Math.min(MAX_CHANNELS, reader.channelCount);
    const total = Math.ceil(reader.duration * reader.sampleRate);
    const builder = new WaveformBuilder(reader.sampleRate, channels, total);
    let frames = 0;
    let reported = 0;
    for await (const block of reader.read(0)) {
      builder.add(block);
      frames += block[0]?.length ?? 0;
      const fraction = Math.min(1, frames / total);
      if (fraction - reported >= 0.02) onProgress((reported = fraction));
    }
    return builder.finish();
  } finally {
    reader.close();
  }
}
