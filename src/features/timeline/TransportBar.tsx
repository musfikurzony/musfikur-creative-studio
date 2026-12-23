import { Magnet, Pause, Play, SkipBack, ZoomIn, ZoomOut } from 'lucide-react';
import type { Ref } from 'react';
import { buttonClass } from '@/components/ui/buttonStyles';
import { Tip } from '@/components/ui/Tip';
import { formatTimecode } from '@/core/time/format';
import type { Project } from '@/core/project/schema';
import type { Micros } from '@/core/time/micros';
import { usePlaybackStore } from '@/stores/playbackStore';
import { useUiStore } from '@/stores/uiStore';
import { CommandButton } from './CommandButton';
import { EditingGuide } from './EditingGuide';
import { MAX_ZOOM } from './zoom';

interface Props {
  project: Project;
  duration: Micros;
  clockRef: Ref<HTMLSpanElement>;
  onStart(): void;
  /** Starts or ends the time selection at the playhead. */
  onSetEdge(edge: 'start' | 'end'): void;
  view: { zoom: number; fit: number; zoomIn(): void; zoomOut(): void; zoomToFit(): void };
}

export function TransportBar({ project, duration, clockRef, onStart, onSetEdge, view }: Props) {
  const status = usePlaybackStore((state) => state.status);
  const active = status !== 'stopped';
  const empty = duration === 0;
  const { snapToGrid, setSnapToGrid } = useUiStore();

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
      <div role="group" aria-label="Edit" className="flex flex-wrap items-center gap-1 sm:ml-3 sm:border-l sm:border-line sm:pl-3">
        {(['split', 'cut', 'copy', 'paste', 'delete'] as const).map((id) => (
          <CommandButton key={id} id={id} project={project} />
        ))}
        {(['start', 'end'] as const).map((edge) => (
          <Tip key={edge} label={`${edge === 'start' ? 'Start' : 'End'} the selection at the playhead (${edge === 'start' ? '[' : ']'})`}>
            <button
              type="button"
              aria-label={`${edge === 'start' ? 'Start' : 'End'} selection at playhead`}
              disabled={empty}
              className={buttonClass('ghost', 'icon', 'font-semibold')}
              onClick={() => onSetEdge(edge)}
            >
              {edge === 'start' ? '[' : ']'}
            </button>
          </Tip>
        ))}
      </div>
      <div className="ml-auto flex items-center gap-1">
        <Tip label="Snap to the time grid">
          <button
            type="button"
            aria-label="Snap to grid"
            aria-pressed={snapToGrid}
            className={buttonClass('ghost', 'icon', 'aria-pressed:bg-line aria-pressed:text-ink')}
            onClick={() => setSnapToGrid(!snapToGrid)}
          >
            <Magnet size={16} aria-hidden="true" />
          </button>
        </Tip>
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
        <EditingGuide />
      </div>
    </div>
  );
}
