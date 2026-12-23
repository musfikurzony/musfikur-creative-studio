import { cx } from '@/components/ui/cx';
import { toggleKey } from '@/core/timeline/edit';
import { curveOf } from '@/core/timeline/keys';
import type { Clip } from '@/core/timeline/timeline';
import { micros, microsToSeconds } from '@/core/time/micros';
import { useProjectStore } from '@/stores/projectStore';
import { applyEdit } from './editCommands';
import { heightOf } from './envelope';

interface Props {
  clip: Clip;
  /** The part to draw, in pixels from the start of the clip. */
  from: number;
  to: number;
  zoom: number;
  top: number;
  height: number;
  locked: boolean;
}

const STEP = 3;

/** The volume of a clip as a line with points to drag. Only there when the volume changes over time. */
export function VolumeEnvelope({ clip, from, to, zoom, top, height, locked }: Props) {
  const volume = curveOf(clip.keys, 'gain');
  if (!volume) return null;
  const points = clip.keys.filter(({ property, time }) => property === 'gain' && time >= 0 && time <= clip.duration);
  // Steps for the curves, and the points themselves, so that corners are sharp.
  const places = [...Array.from({ length: Math.ceil((to - from) / STEP) + 1 }, (_, i) => Math.min(to, from + i * STEP)), ...points.map(({ time }) => microsToSeconds(time) * zoom)]
    .filter((x) => x >= from && x <= to)
    .sort((a, b) => a - b);
  const line = places.map((x) => `${(x - from).toFixed(1)},${(heightOf(volume((x / zoom) * 1e6)) * height).toFixed(1)}`).join(' ');
  const remove = (time: number) => {
    const { current } = useProjectStore.getState();
    if (current.status === 'ready') void applyEdit(current.id, 'Remove volume point', (p) => toggleKey(p, clip.id, 'gain', micros((p.clips.find(({ id }) => id === clip.id)?.start ?? clip.start) + time)));
  };
  return (
    <>
      <svg data-envelope aria-hidden="true" className="pointer-events-none absolute overflow-visible text-ink" style={{ left: from, top, width: to - from, height }}>
        <polyline points={line} fill="none" stroke="currentColor" strokeWidth={1.5} />
      </svg>
      {points.map(({ time, value }) => {
        const x = microsToSeconds(time) * zoom;
        if (x < from || x > to) return null;
        return (
          <span
            key={time}
            data-grip={locked ? undefined : 'gain-key'}
            data-key-time={time}
            data-key-value={value}
            data-testid="volume-point"
            title={`${value} dB`}
            className={cx('absolute z-2 size-2.5 -translate-1/2 rounded-full border border-bg bg-ink before:absolute before:-inset-1 pointer-coarse:before:-inset-3', locked ? 'pointer-events-none' : 'cursor-move touch-none')}
            style={{ left: x, top: top + heightOf(value) * height }}
            onDoubleClick={() => remove(time)}
          />
        );
      })}
    </>
  );
}
