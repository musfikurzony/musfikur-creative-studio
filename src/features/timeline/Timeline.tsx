import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import type { Project } from '@/core/project/schema';
import { rulerTicks } from '@/core/timeline/ruler';
import { timelineDuration } from '@/core/timeline/timeline';
import { formatTimecode } from '@/core/time/format';
import { micros, microsToSeconds, secondsToMicros, type Micros } from '@/core/time/micros';
import { errorMessage } from '@/stores/errorMessage';
import { notify } from '@/stores/notificationStore';
import { usePlaybackStore } from '@/stores/playbackStore';
import { useProjectStore } from '@/stores/projectStore';
import { useWaveformStore } from '@/stores/waveformStore';
import { AudioClip } from './AudioClip';
import { TransportBar } from './TransportBar';
import { useTimelineKeys } from './useTimelineKeys';
import { useTimelineView } from './useTimelineView';

const CLIP_HEIGHT = 132;

/** The project's timeline with its playback controls. `empty` is shown while there are no clips. */
export function Timeline({ project, empty }: { project: Project; empty: ReactNode }) {
  const { clips, tracks, assets, id: projectId } = project;
  const duration = timelineDuration(project);
  const view = useTimelineView(microsToSeconds(duration));
  const { viewport, zoom, width, scrollLeft } = view;
  const [selectedId, setSelectedId] = useState<string>();
  const selected = clips.find((clip) => clip.id === selectedId);
  const status = usePlaybackStore((state) => state.status);
  const clock = useRef<HTMLSpanElement>(null);
  const playhead = useRef<HTMLDivElement>(null);
  const slider = useRef<HTMLDivElement>(null);
  /** While dragging the playhead, it follows the pointer and not the sound. */
  const scrub = useRef<Micros>(undefined);

  useEffect(() => usePlaybackStore.getState().setClips(clips), [clips]);
  useEffect(
    () => () => {
      usePlaybackStore.getState().dispose();
      useWaveformStore.getState().clear();
    },
    [projectId],
  );

  // Written straight to the page: re-rendering sixty times a second would be wasteful.
  const paint = useCallback(() => {
    const position = scrub.current ?? usePlaybackStore.getState().getPosition();
    const x = microsToSeconds(position) * zoom;
    if (playhead.current) playhead.current.style.transform = `translateX(${x}px)`;
    const text = formatTimecode(position);
    if (clock.current) clock.current.textContent = text;
    slider.current?.setAttribute('aria-valuenow', String(Math.round(position / 1000)));
    slider.current?.setAttribute('aria-valuetext', text);
    return x;
  }, [zoom]);

  useLayoutEffect(() => void paint());

  useEffect(() => {
    if (status !== 'playing') return;
    let frame = requestAnimationFrame(function tick() {
      const x = paint();
      // Turn the page when the playhead leaves it, unless the user is dragging.
      if (viewport && scrub.current === undefined) {
        const { scrollLeft: left, clientWidth } = viewport;
        if (x > left + clientWidth || x < left) viewport.scrollTo({ left: x - 40 });
      }
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [status, paint, viewport]);

  const seek = useCallback(
    (position: number) => {
      const target = micros(Math.max(0, Math.min(position, duration)));
      usePlaybackStore.getState().seek(target);
      const x = paint();
      if (viewport && (x < viewport.scrollLeft || x > viewport.scrollLeft + viewport.clientWidth)) {
        viewport.scrollTo({ left: x - viewport.clientWidth / 2 });
      }
    },
    [duration, paint, viewport],
  );

  const removeSelected = selected
    ? () => {
        setSelectedId(undefined);
        useProjectStore
          .getState()
          .removeClip(projectId, selected.id)
          .catch((error: unknown) => notify({ tone: 'error', title: 'The clip wasn’t removed', detail: errorMessage(error) }));
      }
    : undefined;

  useTimelineKeys({ enabled: duration > 0, duration, seek, removeSelected, zoomIn: view.zoomIn, zoomOut: view.zoomOut });

  const timeAt = (event: PointerEvent) => {
    const x = event.clientX - (viewport?.getBoundingClientRect().left ?? 0) + (viewport?.scrollLeft ?? 0);
    return micros(Math.max(0, Math.min(secondsToMicros(x / zoom), duration)));
  };

  const scrubbing = {
    onPointerDown(event: PointerEvent<HTMLDivElement>) {
      if (event.button !== 0 || duration === 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      scrub.current = timeAt(event);
      paint();
    },
    onPointerMove(event: PointerEvent<HTMLDivElement>) {
      if (scrub.current === undefined) return;
      scrub.current = timeAt(event);
      paint();
    },
    onPointerUp(event: PointerEvent<HTMLDivElement>) {
      if (scrub.current === undefined) return;
      scrub.current = undefined;
      seek(timeAt(event));
    },
    onPointerCancel() {
      scrub.current = undefined;
      paint();
    },
  };

  const visibleFrom = scrollLeft;
  const visibleTo = scrollLeft + width;
  const { step, ticks } = useMemo(() => rulerTicks(visibleFrom / zoom, visibleTo / zoom, zoom), [visibleFrom, visibleTo, zoom]);
  const assetNames = useMemo(() => new Map(assets.map((asset) => [asset.id, asset.name])), [assets]);

  return (
    <section aria-label="Timeline" className="flex h-full flex-col bg-surface">
      <TransportBar duration={duration} clockRef={clock} onStart={() => seek(0)} onRemove={removeSelected} view={view} />
      {clips.length === 0 ? (
        <div className="grid flex-1 place-items-center overflow-y-auto">{empty}</div>
      ) : (
        <div
          ref={view.setViewport}
          data-testid="timeline-viewport"
          className="relative min-h-0 flex-1 overflow-auto"
          onScroll={view.onScroll}
        >
          <div className="relative min-h-full" style={{ width: view.contentWidth }}>
            <div
              ref={slider}
              role="slider"
              tabIndex={0}
              aria-label="Playhead"
              aria-valuemin={0}
              aria-valuemax={Math.round(duration / 1000)}
              aria-valuenow={0}
              className="sticky top-0 z-10 h-7 cursor-col-resize touch-none border-b border-line bg-raised -outline-offset-2 select-none"
              {...scrubbing}
            >
              {ticks.map(({ seconds, label }) => (
                <span
                  key={seconds}
                  className="absolute inset-y-0 border-l border-line-strong pl-1.5 text-[11px] leading-7 text-muted tabular-nums"
                  style={{ left: seconds * zoom, width: step * zoom }}
                >
                  {label}
                </span>
              ))}
            </div>
            {tracks.map((track) => (
              <div key={track.id} className="border-b border-line pt-3 pb-3">
                <h3 className="sticky left-0 inline-block px-2 pb-1.5 text-[12px] text-muted">{track.name}</h3>
                <div
                  className="relative"
                  style={{ height: CLIP_HEIGHT }}
                  onClick={(event) => {
                    const clip = (event.target as HTMLElement).closest<HTMLElement>('[data-clip-id]');
                    setSelectedId(clip?.dataset['clipId']);
                    // Pressing Enter on a clip selects it too, but has no position to go to.
                    if (event.detail > 0) {
                      const x = event.clientX - event.currentTarget.getBoundingClientRect().left;
                      seek(secondsToMicros(x / zoom));
                    }
                  }}
                >
                  {clips
                    .filter((clip) => clip.trackId === track.id)
                    .map((clip) => (
                      <AudioClip
                        key={clip.id}
                        clip={clip}
                        name={assetNames.get(clip.assetId ?? '') ?? 'Missing file'}
                        zoom={zoom}
                        visibleFrom={visibleFrom}
                        visibleTo={visibleTo}
                        height={CLIP_HEIGHT}
                        selected={clip.id === selectedId}
                      />
                    ))}
                </div>
              </div>
            ))}
            <div
              ref={playhead}
              aria-hidden="true"
              data-testid="playhead"
              className="pointer-events-none absolute inset-y-0 left-0 z-20 w-0 before:absolute before:inset-y-0 before:-left-px before:w-0.5 before:bg-ink after:sticky after:top-0 after:block after:size-3 after:-translate-x-1/2 after:rounded-b-full after:bg-ink"
            />
          </div>
        </div>
      )}
    </section>
  );
}
