import { canEncodeAudio, getFirstEncodableVideoCodec, type AudioCodec, type VideoCodec } from 'mediabunny';
import type { FrameRate } from '@/core/time/micros';
import { VIDEO_CONTAINERS, videoBitrate, type VideoContainer } from '@/core/video/exportSettings';

/** Best first. H.264 plays almost everywhere, the others are for browsers that cannot make it. */
const VIDEO_CODECS: Record<VideoContainer, VideoCodec[]> = { mp4: ['avc', 'hevc', 'vp9', 'av1'], webm: ['vp9', 'av1', 'vp8'] };
export const CODEC_NAMES: Partial<Record<VideoCodec, string>> = { avc: 'H.264', hevc: 'H.265', vp9: 'VP9', vp8: 'VP8', av1: 'AV1' };

/** What this browser can put into a file of this size, if anything. */
export const videoCodecFor = (container: VideoContainer, { width, height }: { width: number; height: number }, rate: FrameRate): Promise<VideoCodec | null> =>
  getFirstEncodableVideoCodec(VIDEO_CODECS[container], { width, height, bitrate: videoBitrate({ width, height }, rate, 'standard') });

export interface SoundCodec {
  codec: AudioCodec;
  sampleRate: number;
}

/** AAC is missing in some browsers. MP3 inside MP4 plays nearly everywhere too, and comes with the app. */
export async function soundCodecFor(container: VideoContainer, projectRate: number): Promise<SoundCodec | null> {
  const usual = projectRate === 44_100 ? 44_100 : 48_000;
  const can = (codec: AudioCodec, sampleRate: number) => canEncodeAudio(codec, { numberOfChannels: 2, sampleRate, bitrate: 192_000 });
  if (container === 'webm') return (await can('opus', 48_000)) ? { codec: 'opus', sampleRate: 48_000 } : null;
  return { codec: (await can('aac', usual)) ? 'aac' : 'mp3', sampleRate: usual };
}

/** The codec for each kind of file, for showing what can be chosen. */
export async function videoSupport(size: { width: number; height: number }, rate: FrameRate): Promise<Partial<Record<VideoContainer, VideoCodec>>> {
  if (typeof VideoEncoder === 'undefined') return {};
  const found = await Promise.all(
    VIDEO_CONTAINERS.map(async (container) => {
      const [video, sound] = await Promise.all([videoCodecFor(container, size, rate), soundCodecFor(container, 48_000)]);
      return video && sound ? ([container, video] as const) : undefined;
    }),
  );
  return Object.fromEntries(found.filter((entry) => entry !== undefined));
}
