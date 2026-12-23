import type { Project } from '@/core/project/schema';
import { frameToMicros, microsToFrame, micros } from '@/core/time/micros';
import { layersAt } from '@/core/timeline/picture';
import { timelineDuration } from '@/core/timeline/timeline';
import { secondsIn } from './ClipFrames';
import { FramePainter, type PaintedLayer } from './drawFrame';
import { loadFont } from './fonts';
import type { PictureSource } from './openPicture';
import { TextFrame } from './TextFrame';

/** One frame of the project in full size, drawn just like a finished video. */
export async function renderStill(project: Project, time: number, openSource: (assetId: string) => Promise<PictureSource>): Promise<Blob> {
  const { canvas: size, frameRate } = project.settings;
  const last = Math.max(0, timelineDuration(project) - 1);
  const start = frameToMicros(microsToFrame(micros(Math.min(time, last)), frameRate), frameRate);
  const painter = new FramePainter();
  const sources: PictureSource[] = [];
  const layers: PaintedLayer[] = [];
  try {
    for (const layer of layersAt(project, Math.min(start + 1, last))) {
      const { clip } = layer;
      if (clip.text) {
        await loadFont(clip.text.font, clip.text.bold);
        layers.push({ layer, picture: new TextFrame(clip.text, size, layer.written) });
      } else if (clip.assetId) {
        const source = await openSource(clip.assetId);
        sources.push(source);
        const picture = await source.frameAt(secondsIn(source, clip, start));
        if (picture) layers.push({ layer, picture });
      }
    }
    const canvas = new OffscreenCanvas(size.width, size.height);
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('The picture is too large for this browser.');
    painter.draw(context, project, layers);
    return await canvas.convertToBlob({ type: 'image/png' });
  } finally {
    for (const { picture } of layers) picture.close();
    for (const source of sources) source.close();
    painter.dispose();
  }
}
