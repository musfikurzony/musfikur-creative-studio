import type { MouseEvent, PointerEvent } from 'react';
import type { Clip, Track } from '@/core/timeline/timeline';
import { microsToSeconds } from '@/core/time/micros';
import { useEditorStore } from '@/stores/editorStore';
import { AudioClip } from './AudioClip';

const CLIP_HEIGHT = 136;

interface Props {
  track: Track;
  clips: readonly Clip[];
  names: ReadonlyMap<string, string>;
  view: { zoom: number; from: number; to: number };
  onClick(event: MouseEvent<HTMLElement>): void;
  handlers: Record<'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerCancel', (event: PointerEvent<HTMLElement>) => void>;
}

export function TrackRow({ track, clips, names, view, onClick, handlers }: Props) {
  const clipId = useEditorStore((state) => state.clipId);
  const range = useEditorStore((state) => state.range);
  const { zoom, from, to } = view;
  return (
    <div className="border-b border-line pt-3 pb-3">
      <h3 className="sticky left-0 inline-block px-2 pb-1.5 text-[12px] text-muted">{track.name}</h3>
      <div data-testid="lane" className="relative select-none" style={{ height: CLIP_HEIGHT }} onClick={onClick} {...handlers}>
        {clips.map((clip) => (
          <AudioClip
            key={clip.id}
            clip={clip}
            name={names.get(clip.assetId ?? '') ?? 'Missing file'}
            zoom={zoom}
            visibleFrom={from}
            visibleTo={to}
            height={CLIP_HEIGHT}
            selected={clip.id === clipId}
          />
        ))}
        {range && (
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
