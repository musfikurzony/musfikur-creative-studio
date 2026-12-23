import { AudioSampleSource, Mp4OutputFormat, Output, StreamTarget, VideoSample, VideoSampleSource, WebMOutputFormat } from 'mediabunny';
import type { Project } from '@/core/project/schema';
import { frameToMicros } from '@/core/time/micros';
import { mixTracks } from '@/core/timeline/mix';
import { clipEnd, hasSound } from '@/core/timeline/timeline';
import { framesIn, soundBitrate, videoBitrate, type VideoExportSettings } from '@/core/video/exportSettings';
import { toVideoColors, VIDEO_COLORS } from '@/core/video/toVideoColors';
import { openFrom } from '../audio/analyzeMix';
import { BlobWriter } from '../audio/BlobWriter';
import { peakOf, toSample } from '../audio/exportMix';
import { renderMix } from '../audio/MixRenderer';
import { MixReader } from '../audio/sampleMix';
import { openPicture } from './openPicture';
import { ProjectRenderer } from './ProjectRenderer';
import { CODEC_NAMES, soundCodecFor, videoCodecFor } from './videoSupport';

export interface VideoJob {
  project: Project;
  /** Every file that is seen or heard. */
  files: Map<string, Blob>;
  range: { start: number; end: number };
  settings: VideoExportSettings;
}

export interface VideoResult {
  file: Blob;
  /** The loudest sample before clipping, where 1 is the most a file can hold. 0 without sound. */
  peak: number;
  codec: string;
}

/** Sound is written this far ahead of the picture, so that players find both close together in the file. */
const SOUND_AHEAD = 0.5;
/** The shortest piece of sound any of the encoders makes, in samples. */
const SHORTEST_PACKET = 512;

/** Renders a part of a project into a video file. */
export async function exportVideo({ project, files, range, settings }: VideoJob, onProgress: (fraction: number) => void): Promise<VideoResult> {
  const { frameRate, canvas: canvasSize, sampleRate: projectRate } = project.settings;
  const { container, quality } = settings;
  const { first, end } = framesIn(range, frameRate);
  // Both begin with the frame, or they would be a little apart.
  const heard = { start: frameToMicros(first, frameRate), end: range.end };
  const size = settings.resolution ?? canvasSize;
  const mix = mixTracks(project.tracks);
  const isHeard = project.clips.some((clip) => hasSound(clip) && clip.start < range.end && clipEnd(clip) > range.start && (mix.get(clip.trackId)?.gain ?? 0) > 0);

  const codec = await videoCodecFor(container, size, frameRate);
  if (!codec) throw new Error('This browser can’t make a video of this size. Choose a smaller size or another format.');
  const sound = isHeard ? await soundCodecFor(container, projectRate) : null;
  if (isHeard && !sound) throw new Error('This browser can’t make the sound for this format. Choose MP4.');
  if (sound?.codec === 'mp3') {
    const { canEncodeAudio } = await import('mediabunny');
    if (!(await canEncodeAudio('mp3'))) (await import('@mediabunny/mp3-encoder')).registerMp3Encoder();
  }

  const canvas = new OffscreenCanvas(size.width, size.height);
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('A video of this size is too large for this browser.');
  const bytes = new Uint8Array((size.width * size.height * 3) / 2);
  const mixReader = new MixReader();
  const openFile = async (assetId: string) => {
    const file = files.get(assetId);
    if (!file) throw new Error('A file is missing from this device. Replace it in Media first.');
    return openPicture(file);
  };
  const renderer = new ProjectRenderer(project, openFile, (part) => mixReader.sample({ ...part, files }), end);

  const writer = new BlobWriter();
  const format = container === 'mp4' ? new Mp4OutputFormat({ fastStart: 'reserve' }) : new WebMOutputFormat();
  const output = new Output({ format, target: new StreamTarget(writer.stream, { chunked: true }) });
  const pictures = new VideoSampleSource({ codec, bitrate: videoBitrate(size, frameRate, quality), keyFrameInterval: 2 });
  output.addVideoTrack(pictures, { frameRate: frameRate.num / frameRate.den, maximumPacketCount: end - first + 10 });
  const seconds = (heard.end - heard.start) / 1e6;
  const tones = sound && new AudioSampleSource({ codec: sound.codec, bitrate: soundBitrate(quality) });
  if (sound && tones) output.addAudioTrack(tones, { maximumPacketCount: Math.ceil((seconds * sound.sampleRate) / SHORTEST_PACKET) + 100 });
  output.setMetadataTags({ title: project.name });

  const blocks = sound && renderMix(project, heard, sound.sampleRate, openFrom(files));
  let [peak, samples] = [0, 0];
  let soundDone = false;
  /** Adds sound up to a time in the file. */
  async function addSound(until: number) {
    if (!sound || !tones || !blocks) return;
    while (!soundDone && samples / sound.sampleRate < until) {
      const { value: block, done } = await blocks.next();
      if (done) {
        soundDone = true;
        tones.close();
        return;
      }
      peak = Math.max(peak, peakOf(block));
      const sample = toSample(block, samples / sound.sampleRate, sound.sampleRate);
      samples += block[0].length;
      try {
        await tones.add(sample);
      } finally {
        sample.close();
      }
    }
  }

  try {
    await output.start();
    const length = frameRate.den / frameRate.num;
    let reported = -1;
    for (let frame = first; frame < end; frame++) {
      const time = ((frame - first) * frameRate.den) / frameRate.num;
      await addSound(time + SOUND_AHEAD);
      await renderer.draw(context, frame);
      // Waits when the encoder is behind, so memory stays small.
      toVideoColors(context.getImageData(0, 0, size.width, size.height).data, size.width, size.height, bytes);
      const sample = new VideoSample(bytes, { format: 'I420', codedWidth: size.width, codedHeight: size.height, timestamp: time, duration: length, colorSpace: VIDEO_COLORS });
      try {
        await pictures.add(sample);
      } finally {
        sample.close();
      }
      const fraction = (frame + 1 - first) / (end - first);
      if (fraction - reported >= 0.005) onProgress((reported = fraction));
    }
    pictures.close();
    await addSound(Infinity);
    await output.finalize();
  } catch (error) {
    await output.cancel().catch(() => undefined);
    throw error;
  } finally {
    await blocks?.return();
    await renderer.close();
    mixReader.close();
  }
  return { file: writer.toBlob(container === 'mp4' ? 'video/mp4' : 'video/webm'), peak, codec: CODEC_NAMES[codec] ?? codec };
}
