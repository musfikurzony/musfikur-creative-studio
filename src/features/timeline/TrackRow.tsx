import { useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { cx } from '@/components/ui/cx';
import { clipEnd, type Clip, type Track } from '@/core/timeline/timeline';
import { microsToSeconds } from '@/core/time/micros';
import { templateOf } from '@/core/visualizer/registry';
import { useEditorStore } from '@/stores/editorStore';
import { ClipView, type ClipMedia, type ClipPicture } from './ClipView';

/** With more than one track, clips are lower so that several fit on the screen. */
const CLIP_HEIGHT = { alone: 136, shared: 68, text: 44 };

/** Clips this close to the visible part are on the page too. */
const MARGIN = 200;
/** Tracks this far above or below the visible part have their clips ready. */
const NEARBY = 600;
const UNKNOWN: Record<'still' | 'moving', ClipPicture> = { still: { isImage: true, aspect: 16 / 9 }, moving: { isImage: false, aspect: 16 / 9 } };

/** Whether an element is on screen or close to it, inside a scrolling area. */
function useNearby(viewport: HTMLElement | null) {
  const ref = useRef<HTMLDivElement>(null);
  const [nearby, setNearby] = useState(false);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || !viewport) return;
    const [own, area] = [element.getBoundingClientRect(), viewport.getBoundingClientRect()];
    // At once, so that clips on screen do not appear a moment late.
    setNearby(own.bottom > area.top - NEARBY && own.top < area.bottom + NEARBY);
    const observer = new IntersectionObserver((entries) => setNearby(entries.at(-1)?.isIntersecting ?? true), { root: viewport, rootMargin: `${NEARBY}px 0px` });
    observer.observe(element);
    return () => observer.disconnect();
  }, [viewport]);
  return { ref, nearby };
}

interface Props {
  track: Track;
  header: ReactNode;
  /** Whether this is the only track. */
  alone: boolean;
  active: boolean;
  /** Not seen or heard. */
  dimmed: boolean;
  isDropTarget: boolean;
  clips: readonly Clip[];
  media: ReadonlyMap<string, ClipMedia>;
  viewport: HTMLElement | null;
  view: { zoom: number; from: number; to: number };
  onClick(event: MouseEvent<HTMLElement>): void;
  handlers: Record<'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerCancel', (event: PointerEvent<HTMLElement>) => void>;
}

export function TrackRow({ track, header, alone, active, dimmed, isDropTarget, clips, media, viewport, view, onClick, handlers }: Props) {
  const clipId = useEditorStore((state) => state.clipId);
  const range = useEditorStore((state) => state.range);
  const { zoom, from, to } = view;
  const { ref, nearby } = useNearby(viewport);
  const isOnScreen = (clip: Clip | undefined) =>
    clip !== undefined && microsToSeconds(clipEnd(clip)) * zoom >= from - MARGIN && microsToSeconds(clip.start) * zoom <= to + MARGIN;
  // A neighbour on each side stays, so that Tab can move on from the last visible clip.
  const present = nearby ? clips.filter((clip, i) => clip.id === clipId || isOnScreen(clip) || isOnScreen(clips[i - 1]) || isOnScreen(clips[i + 1])) : [];
  const mediaOf = (clip: Clip): ClipMedia => {
    if (clip.text) return { name: clip.text.content.split('\n').find((line) => line.trim()) ?? 'Empty text', picture: undefined };
    if (clip.visual) return { name: templateOf(clip.visual.template)?.name ?? 'Visualizer', picture: undefined };
    const { name = 'Missing file', picture } = media.get(clip.assetId ?? '') ?? {};
    return { name, picture: track.kind === 'video' ? (picture ?? UNKNOWN[clip.still ? 'still' : 'moving']) : undefined };
  };
  const height = track.kind === 'text' ? CLIP_HEIGHT.text : alone ? CLIP_HEIGHT.alone : CLIP_HEIGHT.shared;
  return (
    <div
      ref={ref}
      data-track-id={track.id}
      className={cx('border-b border-line pt-1.5 pb-2.5', active && !alone && 'bg-raised/50', isDropTarget && 'outline-2 -outline-offset-2 outline-video')}
    >
      {header}
      <div data-testid="lane" className={cx('relative select-none', dimmed && 'opacity-45')} style={{ height }} onClick={onClick} {...handlers}>
        {present.map((clip) => (
          <ClipView
            key={clip.id}
            clip={clip}
            {...mediaOf(clip)}
            zoom={zoom}
            visibleFrom={from}
            visibleTo={to}
            height={height}
            locked={track.locked}
            selected={clip.id === clipId}
          />
        ))}
        {range && active && (
          <div
            data-testid="time-selection"
            className="pointer-events-none absolute inset-y-0 z-3 border-x border-video bg-video/25"
            style={{ left: microsToSeconds(range.start) * zoom, width: ((range.end - range.start) / 1e6) * zoom }}
          />
        )}
      </div>
    </div>
  );
}
