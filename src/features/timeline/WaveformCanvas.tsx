import { useEffect, useRef } from 'react';
import { readPeaks, type Waveform } from '@/core/audio/waveform';
import { fadeGain } from '@/core/timeline/fade';
import { curveOf } from '@/core/timeline/keys';
import { sourceLength, type Clip } from '@/core/timeline/timeline';
import { dbToGain } from '@/core/dsp/types';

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
    const pixel = 1 / (zoom * scale);
    const step = pixel * clip.speed;
    // A reversed clip shows the same stretch of the file, read from its other end.
    const sourceStart = clip.reversed
      ? (clip.sourceStart + sourceLength(clip)) / 1e6 - from * clip.speed - count * step
      : clip.sourceStart / 1e6 + from * clip.speed;
    const level = dbToGain(clip.gain);
    const volume = curveOf(clip.keys, 'gain');
    const gains = Float32Array.from({ length: count }, (_, x) => {
      const time = (from + (x + 0.5) * pixel) * 1e6;
      return (volume ? dbToGain(volume(time)) : level) * fadeGain(clip, time);
    });
    for (let channel = 0; channel < channels; channel++) {
      const middle = lane * (channel + 0.5);
      const reach = lane / 2 - 2 * scale;
      const peaks = readPeaks(waveform, channel, sourceStart, step, count);
      context.fillStyle = color;
      context.beginPath();
      for (let x = 0; x < count; x++) {
        const peak = (clip.reversed ? count - 1 - x : x) * 2;
        const top = middle - Math.min(1, (peaks[peak + 1] as number) * (gains[x] as number)) * reach;
        const bottom = middle - Math.max(-1, (peaks[peak] as number) * (gains[x] as number)) * reach;
        // At least one pixel, so silence shows as a line.
        context.rect(x, Math.min(top, middle - 0.5), 1, Math.max(1, bottom - top));
      }
      context.fill();
    }
  }, [waveform, clip, from, zoom, width, height]);

  return <canvas ref={canvasRef} aria-hidden="true" className="block" style={{ width, height }} />;
}
