import { BlobSource, getFirstEncodableVideoCodec, Input, Mp4OutputFormat, Output, StreamTarget, VideoSample, VideoSampleSink, VideoSampleSource, WebMOutputFormat } from 'mediabunny';
import { SMALL_COPY_BITRATE, smallCopySize } from '@/core/media/smallCopy';
import { toVideoColors, VIDEO_COLORS } from '@/core/video/toVideoColors';
import { BlobWriter } from '../audio/BlobWriter';
import type { Report } from '../audio/workerJob';
import { MEDIA_FORMATS } from '../media/formats';

export interface SmallCopyJob {
  file: Blob;
  /** Receives true while the work should wait, so that playing and exporting have the computer to themselves. */
  pause: MessagePort;
}

/** Makes a smaller video with exactly the same frame times, which is quick to decode from any place. Without sound. */
export async function makeSmallCopy({ file, pause }: SmallCopyJob, report: Report): Promise<Blob> {
  let paused = false;
  let resume: (() => void) | undefined;
  pause.onmessage = ({ data }: MessageEvent<boolean>) => {
    paused = data;
    if (!paused) resume?.();
  };
  const input = new Input({ source: new BlobSource(file), formats: MEDIA_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) throw new Error('This browser can’t read the video well enough.');
    // Would lose what makes it see-through.
    if (await track.canBeTransparent()) throw new Error('This video is see-through.');
    const [first, end] = [await track.getFirstTimestamp(), await track.computeDuration()];
    if (first < 0) throw new Error('This video begins before its own start.');
    const { width, height } = smallCopySize({ width: track.displayWidth, height: track.displayHeight });
    const codec = await getFirstEncodableVideoCodec(['avc', 'vp9', 'vp8'], { width, height, bitrate: SMALL_COPY_BITRATE });
    if (!codec) throw new Error('This browser can’t make videos.');

    const context = new OffscreenCanvas(width, height).getContext('2d', { alpha: false, willReadFrequently: true });
    if (!context) throw new Error('There isn’t enough memory.');
    context.imageSmoothingQuality = 'medium';
    const bytes = new Uint8Array((width * height * 3) / 2);
    const writer = new BlobWriter();
    const isMp4 = codec === 'avc';
    const output = new Output({ format: isMp4 ? new Mp4OutputFormat({ fastStart: false }) : new WebMOutputFormat(), target: new StreamTarget(writer.stream, { chunked: true }) });
    // Many key frames, so that jumping around is quick.
    const pictures = new VideoSampleSource({ codec, bitrate: SMALL_COPY_BITRATE, keyFrameInterval: 0.5 });
    output.addVideoTrack(pictures);
    try {
      await output.start();
      for await (const sample of new VideoSampleSink(track).samples()) {
        const { timestamp, duration } = sample;
        sample.draw(context, 0, 0, width, height);
        sample.close();
        toVideoColors(context.getImageData(0, 0, width, height).data, width, height, bytes);
        const small = new VideoSample(bytes, { format: 'I420', codedWidth: width, codedHeight: height, timestamp, duration, colorSpace: VIDEO_COLORS });
        try {
          await pictures.add(small);
        } finally {
          small.close();
        }
        report(Math.min(1, timestamp / end));
        if (paused) await new Promise<void>((resolve) => (resume = resolve));
      }
      pictures.close();
      await output.finalize();
    } catch (error) {
      await output.cancel().catch(() => undefined);
      throw error;
    }
    return writer.toBlob(isMp4 ? 'video/mp4' : 'video/webm');
  } finally {
    input.dispose();
    pause.close();
  }
}
