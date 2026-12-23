import { useEffect } from 'react';
import { cx } from '@/components/ui/cx';
import type { Clip } from '@/core/timeline/timeline';
import { microsToSeconds } from '@/core/time/micros';
import { formatDuration } from '@/features/media/formatMedia';
import { useWaveformStore } from '@/stores/waveformStore';
import { WaveformCanvas } from './WaveformCanvas';

interface Props {
  clip: Clip;
  name: string;
  zoom: number;
  visibleFrom: number;
  visibleTo: number;
  height: number;
  selected: boolean;
}

const TITLE_HEIGHT = 22;

export function AudioClip({ clip, name, zoom, visibleFrom, visibleTo, height, selected }: Props) {
  const assetId = clip.assetId ?? '';
  const entry = useWaveformStore((state) => state.waveforms[assetId]);
  const left = microsToSeconds(clip.start) * zoom;
  const width = Math.max(2, microsToSeconds(clip.duration) * zoom);
  // The part of the clip on screen, with a margin so scrolling does not reveal empty edges.
  const from = Math.max(0, visibleFrom - 200 - left);
  const to = Math.min(width, visibleTo + 200 - left);
  const visible = to > from;

  useEffect(() => {
    if (visible && assetId) useWaveformStore.getState().load(assetId);
  }, [visible, assetId]);

  return (
    <button
      type="button"
      data-clip-id={clip.id}
      aria-pressed={selected}
      aria-label={`${name}, ${formatDuration(clip.duration)}, starts at ${formatDuration(clip.start)}`}
      className={cx(
        'absolute top-0 overflow-hidden rounded-md border text-left -outline-offset-2',
        selected ? 'border-ink bg-audio/25' : 'border-audio/50 bg-audio/12 hover:bg-audio/18',
      )}
      style={{ left, width, height }}
    >
      {visible && (
        <>
          <span
            className="absolute top-0 truncate px-2 text-[12px] leading-[22px]"
            style={{ left: Math.max(0, visibleFrom - left), maxWidth: Math.max(0, Math.min(width, visibleTo - left) - Math.max(0, visibleFrom - left)) }}
          >
            {name}
          </span>
          <span className="absolute text-audio" style={{ left: from, top: TITLE_HEIGHT }}>
            {entry?.status === 'ready' ? (
              <WaveformCanvas
                waveform={entry.waveform}
                startSeconds={microsToSeconds(clip.sourceStart) + from / zoom}
                zoom={zoom}
                width={to - from}
                height={height - TITLE_HEIGHT - 4}
              />
            ) : (
              <span className={cx('px-2 text-[12px] whitespace-nowrap', entry?.status === 'failed' ? 'text-danger' : 'text-muted')}>
                {entry?.status === 'failed'
                  ? entry.message
                  : `Reading sound… ${entry?.progress ? `${Math.round(entry.progress * 100)}%` : ''}`}
              </span>
            )}
          </span>
        </>
      )}
    </button>
  );
}
