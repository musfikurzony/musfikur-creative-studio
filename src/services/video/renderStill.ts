import type { Project } from '@/core/project/schema';
import type { LoadMix } from '../visualizer/Visuals';
import type { PictureSource } from './openPicture';
import { ProjectRenderer } from './ProjectRenderer';

/** One frame of the project in full size, drawn just like a finished video. */
export async function renderStill(project: Project, time: number, openSource: (assetId: string) => Promise<PictureSource>, loadMix: LoadMix): Promise<Blob> {
  const { width, height } = project.settings.canvas;
  const renderer = new ProjectRenderer(project, openSource, loadMix);
  try {
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('The picture is too large for this browser.');
    await renderer.draw(context, renderer.frameAt(time));
    return await canvas.convertToBlob({ type: 'image/png' });
  } finally {
    await renderer.close();
  }
}
