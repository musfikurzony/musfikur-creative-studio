import type { MouseEvent, PointerEvent, ReactNode } from 'react';
import { cx } from '@/components/ui/cx';
import type { Clip, Track } from '@/core/timeline/timeline';
import { microsToSeconds } from '@/core/time/micros';
import { templateOf } from '@/core/visualizer/registry';
import { useEditorStore } from '@/stores/editorStore';
import { ClipView, type ClipMedia } from './ClipView';

/** With more than one track, clips are lower so that several fit on the screen. */
const CLIP_HEIGHT = { alone: 136, shared: 68, text: 44 };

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
  view: { zoom: number; from: number; to: number };
  onClick(event: MouseEvent<HTMLElement>): void;
  handlers: Record<'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerCancel', (event: PointerEvent<HTMLElement>) => void>;
}

export function TrackRow({ track, header, alone, active, dimmed, isDropTarget, clips, media, view, onClick, handlers }: Props) {
  const clipId = useEditorStore((state) => state.clipId);
  const range = useEditorStore((state) => state.range);
  const { zoom, from, to } = view;
  const mediaOf = (clip: Clip): ClipMedia => {
    if (clip.text) return { name: clip.text.content.split('\n').find((line) => line.trim()) ?? 'Empty text', picture: undefined };
    if (clip.visual) return { name: templateOf(clip.visual.template)?.name ?? 'Visualizer', picture: undefined };
    const { name = 'Missing file', picture } = media.get(clip.assetId ?? '') ?? {};
    return { name, picture: track.kind === 'video' ? (picture ?? { isImage: clip.still, aspect: 16 / 9 }) : undefined };
  };
  const height = track.kind === 'text' ? CLIP_HEIGHT.text : alone ? CLIP_HEIGHT.alone : CLIP_HEIGHT.shared;
  return (
    <div
      data-track-id={track.id}
      className={cx('border-b border-line pt-1.5 pb-2.5', active && !alone && 'bg-raised/50', isDropTarget && 'outline-2 -outline-offset-2 outline-video')}
    >
      {header}
      <div data-testid="lane" className={cx('relative select-none', dimmed && 'opacity-45')} style={{ height }} onClick={onClick} {...handlers}>
        {clips.map((clip) => (
          <ClipView
            key={clip.id}
            clip={clip}
            media={mediaOf(clip)}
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
