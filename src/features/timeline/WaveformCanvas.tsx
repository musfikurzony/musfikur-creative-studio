import { useEffect, useRef } from 'react';
import { readPeaks, type Waveform } from '@/core/audio/waveform';

interface Props {
  waveform: Waveform;
  /** Where in the sound the canvas begins. */
  startSeconds: number;
  zoom: number;
  width: number;
  height: number;
}

/** Draws only what is on screen, one bar per device pixel, so long sounds cost no more than short ones. */
export function WaveformCanvas({ waveform, startSeconds, zoom, width, height }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const scale = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const channels = waveform.levels[0]?.peaks.length ?? 0;
    const lane = canvas.height / Math.max(1, channels);
    const color = getComputedStyle(canvas).color;
    for (let channel = 0; channel < channels; channel++) {
      const middle = lane * (channel + 0.5);
      const reach = lane / 2 - 2 * scale;
      const peaks = readPeaks(waveform, channel, startSeconds, 1 / (zoom * scale), canvas.width);
      context.fillStyle = color;
      context.beginPath();
      for (let x = 0; x < canvas.width; x++) {
        const top = middle - (peaks[x * 2 + 1] as number) * reach;
        const bottom = middle - (peaks[x * 2] as number) * reach;
        // At least one pixel, so silence shows as a line.
        context.rect(x, Math.min(top, middle - 0.5), 1, Math.max(1, bottom - top));
      }
      context.fill();
    }
  }, [waveform, startSeconds, zoom, width, height]);

  return <canvas ref={canvasRef} aria-hidden="true" className="block" style={{ width, height }} />;
}
