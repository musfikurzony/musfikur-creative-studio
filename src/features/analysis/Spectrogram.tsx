import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { HIGHEST_HZ, LOWEST_HZ, SPECTRUM_BANDS } from '@/core/audio/analysis';
import { formatTimecode } from '@/core/time/format';
import { secondsToMicros } from '@/core/time/micros';
import { formatParam } from '@/features/effects/formatParam';

interface Props {
  data: Uint8Array;
  columns: number;
  seconds: number;
  /** Where the sound begins on the timeline. */
  startSeconds: number;
}

/** One hue from the background to nearly white: brighter is louder. */
const STOPS = [
  [26, 27, 29],
  [38, 74, 61],
  [84, 150, 119],
  [150, 214, 181],
  [240, 252, 246],
] as const;

function colorAt(level: number): [number, number, number] {
  const at = (level / 255) * (STOPS.length - 1);
  const index = Math.min(STOPS.length - 2, Math.floor(at));
  const [low, high] = [STOPS[index] ?? STOPS[0], STOPS[index + 1] ?? STOPS[0]];
  return [0, 1, 2].map((i) => Math.round((low[i] as number) + ((high[i] as number) - (low[i] as number)) * (at - index))) as [number, number, number];
}

/** Every frequency over time. */
export function Spectrogram({ data, columns, seconds, startSeconds }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [point, setPoint] = useState<{ x: number; y: number }>();

  useEffect(() => {
    const context = canvasRef.current?.getContext('2d');
    if (!context) return;
    const image = context.createImageData(columns, SPECTRUM_BANDS);
    const colors = Array.from({ length: 256 }, (_, level) => colorAt(level));
    for (let column = 0; column < columns; column++) {
      for (let band = 0; band < SPECTRUM_BANDS; band++) {
        const color = colors[data[column * SPECTRUM_BANDS + band] as number] as [number, number, number];
        image.data.set([...color, 255], ((SPECTRUM_BANDS - 1 - band) * columns + column) * 4);
      }
    }
    context.putImageData(image, 0, 0);
  }, [data, columns]);

  const onMove = (event: PointerEvent<HTMLElement>) => {
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    setPoint({ x: Math.max(0, Math.min(0.999, (event.clientX - left) / width)), y: Math.max(0, Math.min(0.999, (event.clientY - top) / height)) });
  };
  const time = (fraction: number) => formatTimecode(secondsToMicros(startSeconds + fraction * seconds), 1);
  const reading = () => {
    if (!point) return 'Brighter is louder';
    const band = Math.floor((1 - point.y) * SPECTRUM_BANDS);
    const level = data[Math.floor(point.x * columns) * SPECTRUM_BANDS + Math.min(SPECTRUM_BANDS - 1, band)] as number;
    const hz = Number((LOWEST_HZ * (HIGHEST_HZ / LOWEST_HZ) ** (1 - point.y)).toPrecision(2));
    return `${time(point.x)}, ${formatParam({ unit: 'Hz', step: 1 }, hz)}: ${Math.round((level / 255) * 100 - 100)} dB`;
  };
  return (
    <figure>
      <figcaption className="mb-1.5 flex flex-wrap justify-between gap-x-4">
        <span className="font-medium">Spectrogram</span>
        <span className="text-[13px] text-muted tabular-nums">{reading()}</span>
      </figcaption>
      <div className="relative h-44 overflow-hidden rounded-sm border border-line" onPointerMove={onMove} onPointerLeave={() => setPoint(undefined)}>
        <canvas ref={canvasRef} width={columns} height={SPECTRUM_BANDS} role="img" aria-label="Frequencies over time" className="size-full" />
        {[100, 1000, 10_000].map((hz) => (
          <span
            key={hz}
            className="pointer-events-none absolute left-1 translate-y-1/2 rounded-sm bg-bg/70 px-1 text-[11px] leading-4 text-ink"
            style={{ bottom: `${(Math.log(hz / LOWEST_HZ) / Math.log(HIGHEST_HZ / LOWEST_HZ)) * 100}%` }}
          >
            {formatParam({ unit: 'Hz', step: 1 }, hz)}
          </span>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-muted tabular-nums">
        <span>{time(0)}</span>
        <span>{time(0.5)}</span>
        <span>{time(1)}</span>
      </div>
    </figure>
  );
}
