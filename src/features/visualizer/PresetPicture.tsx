import { useEffect, useRef } from 'react';
import type { VisualPreset } from '@/core/visualizer/presets';
import { PLAIN_VISUAL } from '@/core/visualizer/settings';
import { SAMPLE_SOUND } from './sampleSound';

const LINES = [
  { time: 0, text: 'First line' },
  { time: 8e6, text: 'Sing along' },
  { time: 14e6, text: 'Next line' },
];

/** What a design looks like, drawn by the same code as the real thing. */
export function PresetPicture({ preset }: { preset: VisualPreset }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let active = true;
    void Promise.all([import('@/services/visualizer/drawScene'), import('@/services/video/fonts')]).then(async ([{ ScenePainter }, { loadFont }]) => {
      const settings = { ...PLAIN_VISUAL, ...preset.settings, lines: LINES, words: { content: 'Title', font: 'montserrat' as const } };
      if (['words', 'lyrics'].includes(settings.template)) {
        await loadFont('montserrat', true);
        settings.params = { size: settings.template === 'words' ? 0.3 : 0.16, around: 1, ...settings.params };
      }
      const context = ref.current?.getContext('2d', { alpha: false });
      if (!active || !context) return;
      const { width, height } = context.canvas;
      context.fillStyle = '#0c0c0e';
      context.fillRect(0, 0, width, height);
      const size = { width: 1920, height: 1080 };
      const picture = new ScenePainter().frame(size, settings, { frame: 330, framesPerSecond: 30, start: 0 }, SAMPLE_SOUND, undefined);
      picture.draw(context, 0, 0, size.width, size.height, 0, 0, width, height);
    });
    return () => void (active = false);
  }, [preset]);
  return <canvas ref={ref} width={224} height={126} aria-hidden="true" className="aspect-video w-full rounded-sm bg-black" />;
}
