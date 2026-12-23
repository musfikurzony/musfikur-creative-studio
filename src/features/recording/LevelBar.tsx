import { useEffect, useRef, useState } from 'react';
import { cx } from '@/components/ui/cx';
import { gainToDb } from '@/core/dsp/types';
import type { Levels } from '@/services/audio/LevelMeter';

const FLOOR = -60;
const toWidth = (level: number) => Math.max(0, Math.min(1, 1 - gainToDb(level) / FLOOR));
/** The bar falls this much of its length per second, so short peaks can be seen. */
const FALL = 1.2;

/** A live stereo level meter. `read` is called on every frame while `active`. */
export function LevelBar({ label, active, read, className }: { label: string; active: boolean; read(): Levels | undefined; className?: string }) {
  const bars = useRef<(HTMLSpanElement | null)[]>([]);
  const [clipped, setClipped] = useState(false);

  useEffect(() => {
    if (!active) return;
    const shown = [0, 0];
    let last = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const levels = read();
      const fall = ((now - last) / 1000) * FALL;
      last = now;
      [levels?.left ?? 0, levels?.right ?? 0].forEach((level, side) => {
        const next = Math.max(toWidth(level), (shown[side] as number) - fall, 0);
        shown[side] = next;
        const bar = bars.current[side];
        if (bar) bar.style.clipPath = `inset(0 ${(1 - next) * 100}% 0 0)`;
        if (level >= 0.999) setClipped(true);
      });
      frame = requestAnimationFrame(tick);
    });
    const elements = bars.current;
    return () => {
      cancelAnimationFrame(frame);
      for (const bar of elements) if (bar) bar.style.clipPath = 'inset(0 100% 0 0)';
    };
  }, [active, read]);

  return (
    <div role="group" aria-label={label} className={cx('flex items-center gap-1.5', className)}>
      <div className="grid flex-1 gap-0.5" title="From -60 to 0 dB">
        {[0, 1].map((side) => (
          <span key={side} className="block h-1.5 overflow-hidden rounded-full bg-line">
            <span
              ref={(element) => void (bars.current[side] = element)}
              className="block h-full bg-linear-to-r from-audio from-80% via-[#e0c069] via-92% to-danger"
              style={{ clipPath: 'inset(0 100% 0 0)' }}
            />
          </span>
        ))}
      </div>
      <button
        type="button"
        aria-label={clipped ? 'Too loud: the sound was cut off. Click to clear.' : 'Not too loud'}
        title={clipped ? 'Too loud: turn it down. Click to clear.' : 'Lights up when the sound is too loud'}
        className={cx('rounded-sm px-1 text-[10px] leading-4 font-semibold', clipped ? 'bg-danger text-bg' : 'bg-line text-muted')}
        onClick={() => setClipped(false)}
      >
        CLIP
      </button>
    </div>
  );
}
