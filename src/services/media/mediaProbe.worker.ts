/// <reference lib="webworker" />
import {
  ADTS,
  BlobSource,
  CanvasSink,
  FLAC,
  Input,
  MATROSKA,
  MP3,
  MP4,
  OGG,
  QTFF,
  WAVE,
  WEBM,
  type InputVideoTrack,
} from 'mediabunny';
import type { MediaDetails } from '@/core/media/schema';
import { SNIFF_BYTES, sniffMedia } from '@/core/media/sniff';
import { secondsToMicros } from '@/core/time/micros';
import type { ProbeFailure, ProbeResponse, ProbeResult } from './protocol';

// Named one by one: "all formats" would include HLS playlists, which can point to other files and sites.
const FORMATS = [MP4, QTFF, WEBM, MATROSKA, WAVE, MP3, FLAC, OGG, ADTS];

const THUMBNAIL_SIZE = 480;
const FINGERPRINT_CHUNK = 1024 * 1024;

class ProbeError extends Error {
  readonly reason: ProbeFailure;
  constructor(reason: ProbeFailure, options?: ErrorOptions) {
    super(reason, options);
    this.reason = reason;
  }
}

self.onmessage = async ({ data: file }: MessageEvent<Blob>) => {
  let response: ProbeResponse;
  try {
    response = { ok: true, result: await probe(file) };
  } catch (error) {
    console.warn('Media could not be read', error);
    response = { ok: false, reason: error instanceof ProbeError ? error.reason : 'unreadable' };
  }
  self.postMessage(response);
};

async function probe(file: Blob): Promise<ProbeResult> {
  if (file.size === 0) throw new ProbeError('empty');
  const sniffed = sniffMedia(new Uint8Array(await file.slice(0, SNIFF_BYTES).arrayBuffer()));
  if (!sniffed) throw new ProbeError('unsupported');
  const [content, fingerprint] = await Promise.all([
    sniffed.type === 'image' ? probeImage(file, sniffed.mimeType) : probeAudioVideo(file),
    computeFingerprint(file),
  ]);
  return { ...content, fingerprint };
}

async function probeImage(file: Blob, mimeType: string): Promise<Omit<ProbeResult, 'fingerprint'>> {
  const bitmap = await createImageBitmap(file);
  try {
    const { width, height } = bitmap;
    return {
      details: {
        kind: 'image',
        mimeType,
        duration: null,
        width,
        height,
        frameRate: null,
        videoCodec: null,
        audioCodec: null,
        sampleRate: null,
        channels: null,
        decodable: true,
      },
      thumbnail: await drawThumbnail(bitmap, width, height),
    };
  } finally {
    bitmap.close();
  }
}

async function probeAudioVideo(file: Blob): Promise<Omit<ProbeResult, 'fingerprint'>> {
  const input = new Input({ source: new BlobSource(file), formats: FORMATS });
  try {
    if (!(await input.canRead())) throw new ProbeError('unsupported');
    const video = await input.getPrimaryVideoTrack();
    const audio = await input.getPrimaryAudioTrack();
    if (!video && !audio) throw new ProbeError('unsupported');

    const canDecodeVideo = video ? await video.canDecode() : true;
    const canDecodeAudio = audio ? await audio.canDecode() : true;
    const containerType = (await input.getFormat()).mimeType;
    const details: MediaDetails = {
      kind: video ? 'video' : 'audio',
      // Containers such as MP4 report video/mp4 even when they only hold sound.
      mimeType: video ? containerType : containerType.replace(/^video\//, 'audio/'),
      duration: secondsToMicros(Math.max(0, await input.computeDuration())),
      width: video ? await video.getDisplayWidth() : null,
      height: video ? await video.getDisplayHeight() : null,
      frameRate: video ? await readFrameRate(video) : null,
      videoCodec: video ? ((await video.getCodec()) ?? 'unknown') : null,
      audioCodec: audio ? ((await audio.getCodec()) ?? 'unknown') : null,
      sampleRate: audio ? await audio.getSampleRate() : null,
      channels: audio ? await audio.getNumberOfChannels() : null,
      decodable: canDecodeVideo && canDecodeAudio,
    };
    return { details, thumbnail: video && canDecodeVideo ? await videoThumbnail(input, video) : null };
  } finally {
    input.dispose();
  }
}

/** Measured from the first packets, so long videos are not scanned to the end. */
async function readFrameRate(video: InputVideoTrack): Promise<number | null> {
  const { averagePacketRate } = await video.computePacketStats(120);
  return Number.isFinite(averagePacketRate) && averagePacketRate > 0 ? Math.round(averagePacketRate * 1000) / 1000 : null;
}

async function videoThumbnail(input: Input, video: InputVideoTrack): Promise<Blob | null> {
  try {
    const start = await video.getFirstTimestamp();
    // A little way in, because many videos open on a black frame.
    const timestamp = start + Math.min(1, ((await input.computeDuration([video])) - start) / 4);
    const wrapped = await new CanvasSink(video).getCanvas(timestamp);
    return wrapped && (await drawThumbnail(wrapped.canvas, wrapped.canvas.width, wrapped.canvas.height));
  } catch (error) {
    // The video is still usable without a picture in the library.
    console.warn('No thumbnail', error);
    return null;
  }
}

async function drawThumbnail(source: CanvasImageSource, width: number, height: number): Promise<Blob | null> {
  const scale = Math.min(1, THUMBNAIL_SIZE / Math.max(width, height));
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.convertToBlob({ type: 'image/webp', quality: 0.8 });
}

/** Hash of the size plus the start, middle and end. Hashing all of a large video would take too long. */
async function computeFingerprint(file: Blob): Promise<string | null> {
  if (!crypto.subtle) return null;
  const middle = Math.floor(file.size / 2);
  const sample =
    file.size <= FINGERPRINT_CHUNK * 3
      ? file
      : new Blob([
          file.slice(0, FINGERPRINT_CHUNK),
          file.slice(middle, middle + FINGERPRINT_CHUNK),
          file.slice(-FINGERPRINT_CHUNK),
        ]);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', await sample.arrayBuffer()));
  return `${file.size}-${Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}
