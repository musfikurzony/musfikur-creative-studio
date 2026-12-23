import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { Plus } from 'lucide-react';
import { buttonClass } from '@/components/ui/buttonStyles';
import type { Project } from '@/core/project/schema';
import { rulerTicks } from '@/core/timeline/ruler';
import { timelineDuration } from '@/core/timeline/timeline';
import { addTrack, findTrack, shownTracks, type TrackKind } from '@/core/timeline/tracks';
import { formatTimecode } from '@/core/time/format';
import { micros, microsToSeconds, secondsToMicros } from '@/core/time/micros';
import { useMediaStore } from '@/stores/mediaStore';
import { useEditorStore } from '@/stores/editorStore';
import { usePlaybackStore } from '@/stores/playbackStore';
import { useRecordingStore } from '@/stores/recordingStore';
import { useWaveformStore } from '@/stores/waveformStore';
import { audibleClipsOf } from './audible';
import { applyEdit } from './editCommands';
import type { ClipMedia } from './ClipView';
import { filmstrip } from './filmstrips';
import { EmptyLane } from './EmptyLane';
import { TrackHeader } from './TrackHeader';
import { TrackRow } from './TrackRow';
import { TransportBar } from './TransportBar';
import { useClipGestures } from './useClipGestures';
import { useMediaDrop } from './useMediaDrop';
import { useTimelineKeys } from './useTimelineKeys';
import { useTimelineView } from './useTimelineView';

/** From front to back, then sound. A kind without a track still has its place, so that it is clear where files go. */
const KINDS: readonly TrackKind[] = ['text', 'video', 'audio'];

/** The project's timeline with its playback controls. `empty` is shown while there are no clips, and `soundOnly` leaves pictures out. */
export function Timeline({ project, empty, soundOnly }: { project: Project; empty: ReactNode; soundOnly: boolean }) {
  const { clips, tracks, effects, assets, id: projectId } = project;
  const duration = timelineDuration(project);
  const [draftDuration, setDraftDuration] = useState(duration);
  const view = useTimelineView(microsToSeconds(duration), microsToSeconds(micros(Math.max(duration, draftDuration))));
  const { viewport, zoom, width, scrollLeft } = view;
  const trackAt = (clientY: number) => {
    const row = [...(viewport?.querySelectorAll<HTMLElement>('[data-track-id]') ?? [])].find((element) => {
      const { top, bottom } = element.getBoundingClientRect();
      return clientY >= top && clientY < bottom;
    });
    return tracks.find((track) => track.id === row?.dataset['trackId']);
  };
  const { draft, handlers, wasDragged } = useClipGestures({ project, zoom, viewport, onDragStart: view.holdZoom, trackAt });
  const [dropTarget, setDropTarget] = useState<string>();
  const lanes = shownTracks(project);
  const drop = useMediaDrop({ project, zoom, viewport, soundOnly, trackAt });
  const activeTrackId = useEditorStore((state) => findTrack(project, state.trackId)?.id);
  const anySolo = lanes.some((track) => track.kind !== 'text' && track.solo);
  const shown = audibleClipsOf(draft ?? project);
  const shownDuration = draft ? timelineDuration(draft) : duration;
  if (shownDuration !== draftDuration) setDraftDuration(shownDuration);
  const selectedId = useEditorStore((state) => state.clipId);
  const jumps = usePlaybackStore((state) => state.jumps);
  const status = usePlaybackStore((state) => state.status);
  const clock = useRef<HTMLSpanElement>(null);
  const playhead = useRef<HTMLDivElement>(null);
  const slider = useRef<HTMLDivElement>(null);

  useEffect(() => usePlaybackStore.getState().setClips(audibleClipsOf({ clips, tracks })), [clips, tracks]);
  useEffect(() => usePlaybackStore.getState().setTracks(tracks), [tracks]);
  useEffect(() => usePlaybackStore.getState().setEffects(effects, tracks), [effects, tracks]);
  useEffect(
    () => () => {
      const { status: recording, stop } = useRecordingStore.getState();
      const { dispose } = usePlaybackStore.getState();
      // Leaving while recording keeps what was recorded.
      if (recording === 'idle') dispose();
      else void stop().finally(dispose);
      useWaveformStore.getState().clear();
      filmstrip.clear();
      useEditorStore.getState().selectClip(undefined);
    },
    [projectId],
  );

  // Written straight to the page: re-rendering sixty times a second would be wasteful.
  const paint = useCallback(() => {
    const { getScrub, getPosition } = usePlaybackStore.getState();
    // While dragging the playhead, it follows the pointer and not the sound.
    const position = getScrub() ?? getPosition();
    const x = microsToSeconds(position) * zoom;
    if (playhead.current) playhead.current.style.transform = `translateX(${x}px)`;
    const text = formatTimecode(position);
    if (clock.current) clock.current.textContent = text;
    slider.current?.setAttribute('aria-valuenow', String(Math.round(position / 1000)));
    slider.current?.setAttribute('aria-valuetext', text);
    return x;
  }, [zoom]);

  // Whenever the position may have changed without playing: a jump, an edit, or reaching the end.
  useLayoutEffect(() => void paint(), [paint, jumps, clips, status]);

  useEffect(() => {
    if (status !== 'playing') return;
    let frame = requestAnimationFrame(function tick() {
      const x = paint();
      // Turn the page when the playhead leaves it, unless the user is dragging.
      if (viewport && usePlaybackStore.getState().getScrub() === undefined) {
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

  const setEdge = useCallback(
    (edge: 'start' | 'end') => {
      const position = usePlaybackStore.getState().getPosition();
      const { range, selectRange } = useEditorStore.getState();
      const start = edge === 'start' ? position : (range?.start ?? 0);
      const end = edge === 'end' ? position : (range?.end ?? duration);
      // Past the other edge, the selection runs on to the end or start of the project.
      const next = start < end ? { start, end } : edge === 'start' ? { start, end: duration } : { start: 0, end };
      if (next.start < next.end) selectRange({ start: micros(next.start), end: micros(next.end) });
    },
    [duration],
  );

  useTimelineKeys({ project, duration, seek, setEdge, zoomIn: view.zoomIn, zoomOut: view.zoomOut });

  // Bring a newly added or pasted clip into view.
  useEffect(() => {
    const clip = clips.find((c) => c.id === selectedId);
    if (!clip || !viewport) return;
    const left = microsToSeconds(clip.start) * zoom;
    const right = left + microsToSeconds(clip.duration) * zoom;
    if (right <= viewport.scrollLeft || left >= viewport.scrollLeft + viewport.clientWidth) viewport.scrollTo({ left: left - 40 });
    // Only when the selection changes. Scrolling away from a selected clip is fine.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  const onLaneClick = (event: MouseEvent<HTMLElement>, trackId: string) => {
    if (wasDragged.current) {
      wasDragged.current = false;
      return;
    }
    const clip = (event.target as HTMLElement).closest<HTMLElement>('[data-clip-id]');
    useEditorStore.getState().selectClip(clip?.dataset['clipId'], trackId);
    // Pressing Enter on a clip selects it too, but has no position to go to.
    if (event.detail > 0) seek(secondsToMicros((event.clientX - event.currentTarget.getBoundingClientRect().left) / zoom));
  };

  const timeAt = (event: PointerEvent) => {
    const x = event.clientX - (viewport?.getBoundingClientRect().left ?? 0) + (viewport?.scrollLeft ?? 0);
    return micros(Math.max(0, Math.min(secondsToMicros(x / zoom), duration)));
  };

  const scrubbing = {
    onPointerDown(event: PointerEvent<HTMLDivElement>) {
      if (event.button !== 0 || duration === 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      usePlaybackStore.getState().setScrub(timeAt(event));
      paint();
    },
    onPointerMove(event: PointerEvent<HTMLDivElement>) {
      if (usePlaybackStore.getState().getScrub() === undefined) return;
      usePlaybackStore.getState().setScrub(timeAt(event));
      paint();
    },
    onPointerUp(event: PointerEvent<HTMLDivElement>) {
      if (usePlaybackStore.getState().getScrub() === undefined) return;
      usePlaybackStore.getState().setScrub(undefined);
      seek(timeAt(event));
    },
    onPointerCancel() {
      usePlaybackStore.getState().setScrub(undefined);
      paint();
    },
  };

  const visibleFrom = scrollLeft;
  const visibleTo = scrollLeft + width;
  const { step, ticks } = useMemo(() => rulerTicks(visibleFrom / zoom, visibleTo / zoom, zoom), [visibleFrom, visibleTo, zoom]);
  const items = useMediaStore((state) => state.items);
  const media = useMemo(() => {
    const sizes = new Map(items.map((item) => [item.id, item]));
    return new Map(
      assets.map(({ id, name, kind }): [string, ClipMedia] => {
        const { width: w, height: h } = sizes.get(id) ?? {};
        return [id, { name, picture: { isImage: kind === 'image', aspect: w && h ? w / h : 16 / 9 } }];
      }),
    );
  }, [assets, items]);
  const add = (kind: TrackKind) => {
    let id = '';
    void applyEdit(projectId, 'Add track', (p) => {
      const { project: next, track } = addTrack(p, kind);
      id = track.id;
      return { project: next };
    }).then((added) => added && useEditorStore.getState().selectTrack(id));
  };

  return (
    <section aria-label="Timeline" className="flex h-full flex-col bg-surface">
      <TransportBar project={project} duration={duration} clockRef={clock} onStart={() => seek(0)} onSetEdge={setEdge} view={view} />
      <div
        ref={view.setViewport}
        data-testid="timeline-viewport"
        className="relative min-h-0 flex-1 overflow-auto"
        onScroll={view.onScroll}
        {...drop.handlers}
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
          {KINDS.map((kind) => {
            const ofKind = lanes.filter((track) => track.kind === kind);
            if (ofKind.length === 0) return (!soundOnly || kind === 'audio') && <EmptyLane key={kind} kind={kind} isDropTarget={drop.spot?.kind === kind} />;
            return ofKind.map((track) => (
              <TrackRow
                key={track.id}
                track={track}
                alone={soundOnly && lanes.length === 1}
                active={track.id === activeTrackId}
                dimmed={track.kind !== 'audio' ? track.hidden : track.muted || (anySolo && !track.solo)}
                isDropTarget={track.id === dropTarget || track.id === drop.spot?.trackId}
                header={
                  <TrackHeader
                    project={project}
                    track={track}
                    active={track.id === activeTrackId}
                    width={width}
                    trackAt={trackAt}
                    onDropTarget={setDropTarget}
                  />
                }
                clips={shown.filter((clip) => clip.trackId === track.id)}
                media={media}
                view={{ zoom, from: visibleFrom, to: visibleTo }}
                onClick={(event) => onLaneClick(event, track.id)}
                handlers={handlers}
              />
            ));
          })}
          {clips.length === 0 && <div className="sticky left-0" style={{ width: width || '100%' }}>{empty}</div>}
          <div className="sticky left-2 my-2 inline-flex gap-1">
            <button type="button" className={buttonClass('ghost', 'md', 'h-8 px-2')} onClick={() => add('audio')}>
              <Plus size={15} aria-hidden="true" /> Add audio track
            </button>
            <button type="button" className={buttonClass('ghost', 'md', 'h-8 px-2')} onClick={() => add('video')}>
              <Plus size={15} aria-hidden="true" /> Add video track
            </button>
            <button type="button" className={buttonClass('ghost', 'md', 'h-8 px-2')} onClick={() => add('text')}>
              <Plus size={15} aria-hidden="true" /> Add text track
            </button>
          </div>
          {drop.spot && (
            <div
              aria-hidden="true"
              data-testid="drop-line"
              className="pointer-events-none absolute inset-y-0 z-20 w-0.5 bg-video"
              style={{ left: microsToSeconds(micros(drop.spot.start)) * zoom }}
            />
          )}
          <div
            ref={playhead}
            aria-hidden="true"
            data-testid="playhead"
            className="pointer-events-none absolute inset-y-0 left-0 z-20 w-0 before:absolute before:inset-y-0 before:-left-px before:w-0.5 before:bg-ink after:sticky after:top-0 after:block after:size-3 after:-translate-x-1/2 after:rounded-b-full after:bg-ink"
          />
        </div>
      </div>
    </section>
  );
}
