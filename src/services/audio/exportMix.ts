import { canEncodeAudio, AudioSample, AudioSampleSource, FlacOutputFormat, Mp3OutputFormat, Mp4OutputFormat, OggOutputFormat, Output, StreamTarget, WavOutputFormat, type AudioCodec, type AudioEncodingConfig, type OutputFormat } from 'mediabunny';
import { exportFormat, exportSampleRate, type AudioExportSettings } from '@/core/audio/exportFormats';
import { dbToGain } from '@/core/dsp/types';
import { openFrom } from './analyzeMix';
import { BlobWriter } from './BlobWriter';
import { renderMix, type MixSource } from './MixRenderer';

export interface ExportJob {
  source: MixSource;
  /** Only the files the source uses. */
  files: Map<string, Blob>;
  range: { start: number; end: number };
  /** Of the project. The format may need another one. */
  sampleRate: number;
  settings: AudioExportSettings;
  title: string;
}

export interface ExportResult {
  file: Blob;
  /** The loudest sample before any clipping, where 1 is the most a file can hold. */
  peak: number;
}

const NORMAL_PEAK = dbToGain(-1);
/** Classic WAV files end at 4 GB. */
const LARGE_WAV = 4e9;

/** `plainText` says whether the title and artist are plain English letters. The usual WAV tags cannot hold others. */
async function encoderFor({ format, quality }: AudioExportSettings, bytes: number, plainText: boolean): Promise<[OutputFormat, AudioEncodingConfig]> {
  const lossy = (codec: AudioCodec): AudioEncodingConfig => ({ codec, bitrate: quality * 1000 });
  switch (format) {
    case 'wav':
      return [new WavOutputFormat({ large: bytes > LARGE_WAV, metadataFormat: plainText ? 'info' : 'id3' }), { codec: quality === 16 ? 'pcm-s16' : quality === 24 ? 'pcm-s24' : 'pcm-f32' }];
    case 'mp3':
      if (!(await canEncodeAudio('mp3'))) (await import('@mediabunny/mp3-encoder')).registerMp3Encoder();
      return [new Mp3OutputFormat(), lossy('mp3')];
    case 'flac':
      if (!(await canEncodeAudio('flac'))) (await import('@mediabunny/flac-encoder')).registerFlacEncoder();
      return [new FlacOutputFormat(), { codec: 'flac' }];
    case 'm4a':
      return [new Mp4OutputFormat({ fastStart: false }), lossy('aac')];
    case 'ogg':
      return [new OggOutputFormat(), lossy('opus')];
  }
}

/** Renders a mix into a sound file. */
export async function exportMix(job: ExportJob, onProgress: (fraction: number) => void): Promise<ExportResult> {
  const { settings, range } = job;
  const { channels, normalize } = settings;
  const sampleRate = exportSampleRate(exportFormat(settings.format), job.sampleRate);
  const total = Math.max(1, Math.round(((range.end - range.start) / 1e6) * sampleRate));

  async function* render(from: number, to: number) {
    let frames = 0;
    let reported = -1;
    for await (const [left, right] of renderMix(job.source, range, sampleRate, openFrom(job.files))) {
      if (channels === 1) for (let i = 0; i < left.length; i++) left[i] = ((left[i] as number) + (right[i] as number)) / 2;
      yield channels === 1 ? [left] : [left, right];
      frames += left.length;
      const fraction = from + (to - from) * (frames / total);
      if (fraction - reported >= 0.01) onProgress((reported = fraction));
    }
  }

  let peak = 0;
  let gain = 1;
  if (normalize) {
    for await (const block of render(0, 0.4)) peak = Math.max(peak, peakOf(block));
    if (peak > 0) gain = NORMAL_PEAK / peak;
    peak *= gain;
  }

  const writer = new BlobWriter();
  const [format, encoding] = await encoderFor(settings, total * channels * (settings.quality / 8), /^[ -~]*$/.test(job.title + settings.artist));
  const output = new Output({ format, target: new StreamTarget(writer.stream, { chunked: true }) });
  const track = new AudioSampleSource(encoding);
  output.addAudioTrack(track);
  output.setMetadataTags({ title: job.title, ...(settings.artist && { artist: settings.artist }) });
  try {
    await output.start();
    let frames = 0;
    const whole = settings.quality === 16;
    for await (const block of render(normalize ? 0.4 : 0, 1)) {
      if (!normalize) peak = Math.max(peak, peakOf(block));
      const sample = new AudioSample({
        data: interleave(block, gain, whole, settings.quality === 32),
        format: whole ? 's16' : 'f32',
        numberOfChannels: channels,
        sampleRate,
        timestamp: frames / sampleRate,
      });
      frames += block[0]?.length ?? 0;
      try {
        // Waits when the encoder is behind, so memory stays small.
        await track.add(sample);
      } finally {
        sample.close();
      }
    }
    await output.finalize();
  } catch (error) {
    await output.cancel().catch(() => undefined);
    throw error;
  }
  return { file: writer.toBlob(exportFormat(settings.format).mimeType), peak };
}

export function peakOf(block: readonly Float32Array[]): number {
  let peak = 0;
  for (const channel of block) for (let i = 0; i < channel.length; i++) peak = Math.max(peak, Math.abs(channel[i] as number));
  return peak;
}

/** Stereo sound for the encoder of a video. */
export const toSample = (block: readonly [Float32Array, Float32Array], timestamp: number, sampleRate: number): AudioSample =>
  new AudioSample({ data: interleave(block, 1, false, false), format: 'f32', numberOfChannels: 2, sampleRate, timestamp });

function interleave(block: readonly Float32Array[], gain: number, whole: boolean, unlimited: boolean): Int16Array<ArrayBuffer> | Float32Array<ArrayBuffer> {
  const frames = block[0]?.length ?? 0;
  const data = whole ? new Int16Array(frames * block.length) : new Float32Array(frames * block.length);
  block.forEach((channel, offset) => {
    for (let i = 0; i < frames; i++) {
      const exact = (channel[i] as number) * gain;
      const sample = unlimited ? exact : Math.max(-1, Math.min(1, exact));
      data[i * block.length + offset] = whole ? Math.min(32_767, Math.round(sample * 32_768)) : sample;
    }
  });
  return data;
}
