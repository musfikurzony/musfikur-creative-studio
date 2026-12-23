import { useState, type PointerEvent } from 'react';
import { HIGHEST_HZ, LOWEST_HZ, SPECTRUM_BANDS } from '@/core/audio/analysis';
import { formatParam } from '@/features/effects/formatParam';

const [WIDTH, HEIGHT] = [600, 150];
const [TOP, BOTTOM] = [0, -100];
const LINES = [100, 1000, 10_000];

const xOf = (hz: number) => (Math.log(hz / LOWEST_HZ) / Math.log(HIGHEST_HZ / LOWEST_HZ)) * 100;
const yOf = (db: number) => (Math.max(0, Math.min(1, (TOP - db) / (TOP - BOTTOM))) * 100);
const hzOf = (band: number) => LOWEST_HZ * (HIGHEST_HZ / LOWEST_HZ) ** ((band + 0.5) / SPECTRUM_BANDS);
const hertz = (hz: number) => formatParam({ unit: 'Hz', step: 1 }, hz);

/** How loud each frequency is on average. */
export function SpectrumChart({ spectrum }: { spectrum: Float32Array }) {
  const [band, setBand] = useState<number>();
  const points = Array.from(spectrum, (db, i) => `${(xOf(hzOf(i)) / 100) * WIDTH},${(yOf(db) / 100) * HEIGHT}`);
  const loudest = spectrum.indexOf(Math.max(...spectrum));
  const onMove = (event: PointerEvent<HTMLElement>) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    setBand(Math.max(0, Math.min(SPECTRUM_BANDS - 1, Math.floor(((event.clientX - left) / width) * SPECTRUM_BANDS))));
  };
  return (
    <figure>
      <figcaption className="mb-1.5 flex flex-wrap justify-between gap-x-4">
        <span className="font-medium">Average spectrum</span>
        <span className="text-[13px] text-muted tabular-nums">
          {band === undefined
            ? `Loudest around ${hertz(Number(hzOf(loudest).toPrecision(2)))}`
            : `${hertz(Number(hzOf(band).toPrecision(2)))}: ${(spectrum[band] as number).toFixed(0)} dB`}
        </span>
      </figcaption>
      <div className="relative h-36 border-b border-line-strong" onPointerMove={onMove} onPointerLeave={() => setBand(undefined)}>
        {[-20, -40, -60, -80].map((db) => (
          <span key={db} className="absolute inset-x-0 border-t border-line text-[11px] leading-none text-muted" style={{ top: `${yOf(db)}%` }}>
            <span className="absolute top-0.5 right-0">{db} dB</span>
          </span>
        ))}
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" className="absolute inset-0 size-full text-audio" aria-hidden="true">
          <path d={`M${points.join('L')}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        {band !== undefined && (
          <>
            <span className="absolute inset-y-0 w-px bg-muted" style={{ left: `${xOf(hzOf(band))}%` }} />
            <span
              className="absolute size-2 -translate-1/2 rounded-full bg-audio ring-2 ring-surface"
              style={{ left: `${xOf(hzOf(band))}%`, top: `${yOf(spectrum[band] as number)}%` }}
            />
          </>
        )}
      </div>
      <div className="relative h-5 text-[11px] text-muted">
        {LINES.map((hz) => (
          <span key={hz} className="absolute top-1 -translate-x-1/2" style={{ left: `${xOf(hz)}%` }}>
            {hertz(hz)}
          </span>
        ))}
      </div>
    </figure>
  );
}
