import { Pause, Play, SkipBack, Trash2, ZoomIn, ZoomOut } from 'lucide-react';
import type { Ref } from 'react';
import { buttonClass } from '@/components/ui/buttonStyles';
import { Tip } from '@/components/ui/Tip';
import { formatTimecode } from '@/core/time/format';
import type { Micros } from '@/core/time/micros';
import { usePlaybackStore } from '@/stores/playbackStore';
import { MAX_ZOOM } from './zoom';

interface Props {
  duration: Micros;
  clockRef: Ref<HTMLSpanElement>;
  onStart(): void;
  onRemove: (() => void) | undefined;
  view: { zoom: number; fit: number; zoomIn(): void; zoomOut(): void; zoomToFit(): void };
}

export function TransportBar({ duration, clockRef, onStart, onRemove, view }: Props) {
  const status = usePlaybackStore((state) => state.status);
  const active = status !== 'stopped';
  const empty = duration === 0;

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-1 gap-y-1 border-b border-line px-2 py-1.5">
      <Tip label="Go to start (Home)">
        <button type="button" aria-label="Go to start" disabled={empty} className={buttonClass('ghost', 'icon')} onClick={onStart}>
          <SkipBack size={16} aria-hidden="true" />
        </button>
      </Tip>
      <Tip label={active ? 'Pause (Space)' : 'Play (Space)'}>
        <button
          type="button"
          aria-label={active ? 'Pause' : 'Play'}
          disabled={empty}
          className={buttonClass('primary', 'icon')}
          onClick={() => usePlaybackStore.getState().toggle()}
        >
          {active ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
        </button>
      </Tip>
      <p className="ml-2 tabular-nums">
        <span ref={clockRef} data-testid="clock" className="font-medium">
          0:00.000
        </span>
        <span className="text-muted"> / {formatTimecode(duration)}</span>
      </p>
      <div className="ml-auto flex items-center gap-1">
        {onRemove && (
          <button type="button" className={buttonClass('ghost', 'md', 'h-8')} onClick={onRemove}>
            <Trash2 size={15} aria-hidden="true" /> Remove clip
          </button>
        )}
        <Tip label="Zoom out (−)">
          <button
            type="button"
            aria-label="Zoom out"
            disabled={empty || view.zoom <= Math.min(view.fit, 40)}
            className={buttonClass('ghost', 'icon')}
            onClick={view.zoomOut}
          >
            <ZoomOut size={16} aria-hidden="true" />
          </button>
        </Tip>
        <Tip label="Zoom in (+)">
          <button
            type="button"
            aria-label="Zoom in"
            disabled={empty || view.zoom >= MAX_ZOOM}
            className={buttonClass('ghost', 'icon')}
            onClick={view.zoomIn}
          >
            <ZoomIn size={16} aria-hidden="true" />
          </button>
        </Tip>
        <button type="button" disabled={empty} className={buttonClass('ghost', 'md', 'h-8')} onClick={view.zoomToFit}>
          Fit
        </button>
      </div>
    </div>
  );
}
