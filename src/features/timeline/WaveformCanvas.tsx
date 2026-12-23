import { useEffect, useRef } from 'react';
import { readPeaks, type Waveform } from '@/core/audio/waveform';
import { fadeGain } from '@/core/timeline/fade';
import type { Clip } from '@/core/timeline/timeline';

interface Props {
  waveform: Waveform;
  clip: Clip;
  /** How far into the clip the canvas begins. */
  from: number;
  zoom: number;
  width: number;
  height: number;
}

/** Draws only what is on screen, one bar per device pixel, so long sounds cost no more than short ones. */
export function WaveformCanvas({ waveform, clip, from, zoom, width, height }: Props) {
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
    const count = canvas.width;
    const step = 1 / (zoom * scale);
    // A reversed clip shows the same stretch of the file, read from its other end.
    const sourceStart = clip.reversed
      ? (clip.sourceStart + clip.duration) / 1e6 - from - count * step
      : clip.sourceStart / 1e6 + from;
    const gains = Float32Array.from({ length: count }, (_, x) => fadeGain(clip, (from + (x + 0.5) * step) * 1e6));
    for (let channel = 0; channel < channels; channel++) {
      const middle = lane * (channel + 0.5);
      const reach = lane / 2 - 2 * scale;
      const peaks = readPeaks(waveform, channel, sourceStart, step, count);
      context.fillStyle = color;
      context.beginPath();
      for (let x = 0; x < count; x++) {
        const peak = (clip.reversed ? count - 1 - x : x) * 2;
        const size = reach * (gains[x] as number);
        const top = middle - (peaks[peak + 1] as number) * size;
        const bottom = middle - (peaks[peak] as number) * size;
        // At least one pixel, so silence shows as a line.
        context.rect(x, Math.min(top, middle - 0.5), 1, Math.max(1, bottom - top));
      }
      context.fill();
    }
  }, [waveform, clip, from, zoom, width, height]);

  return <canvas ref={canvasRef} aria-hidden="true" className="block" style={{ width, height }} />;
}
