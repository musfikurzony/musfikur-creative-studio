import { memo, useEffect } from 'react';
import { cx } from '@/components/ui/cx';
import { hasSound, type Clip } from '@/core/timeline/timeline';
import { microsToSeconds } from '@/core/time/micros';
import { formatDuration } from '@/features/media/formatMedia';
import { useWaveformStore } from '@/stores/waveformStore';
import { FilmstripCanvas } from './FilmstripCanvas';
import type { Grip } from './useClipGestures';
import { VolumeEnvelope } from './VolumeEnvelope';
import { WaveformCanvas } from './WaveformCanvas';

export interface ClipPicture {
  isImage: boolean;
  aspect: number;
}

/** What the timeline shows of a file. */
export interface ClipMedia {
  name: string;
  /** Undefined when it is only used for its sound. */
  picture: ClipPicture | undefined;
}

interface Props extends ClipMedia {
  /** With crossfades worked out, as from audibleClips. */
  clip: Clip;
  zoom: number;
  visibleFrom: number;
  visibleTo: number;
  height: number;
  selected: boolean;
  /** Without handles, since nothing can be changed. */
  locked: boolean;
}

const TITLE_HEIGHT = 24;
/** Narrower clips have no room for handles. Zoom in to reach them. */
const MIN_WIDTH_FOR_HANDLES = 36;
/** Narrower clips are only a colored block. Nothing could be made out on them. */
const MIN_WIDTH_FOR_CONTENT = 10;

/** Drawn again only when something about it changes. A project can have thousands. */
export const ClipView = memo(function ClipView({ clip, name, picture, zoom, visibleFrom, visibleTo, height, selected, locked }: Props) {
  const assetId = clip.assetId ?? '';
  const entry = useWaveformStore((state) => state.waveforms[assetId]);
  const left = microsToSeconds(clip.start) * zoom;
  const width = Math.max(2, microsToSeconds(clip.duration) * zoom);
  // The part of the clip on screen, with a margin so scrolling does not reveal empty edges.
  const from = Math.max(0, visibleFrom - 200 - left);
  const to = Math.min(width, visibleTo + 200 - left);
  const visible = to > from && width >= MIN_WIDTH_FOR_CONTENT;
  const audible = hasSound(clip);
  const bodyHeight = height - TITLE_HEIGHT - 4;
  const pictureHeight = !picture ? 0 : audible ? Math.round(bodyHeight * 0.62) : bodyHeight;
  /** Drawn by the app itself, without a file. */
  const isDrawn = clip.text !== null || clip.visual !== null;
  const marks = [...new Set(clip.keys.flatMap(({ property, time }) => (property !== 'gain' && time >= 0 && time < clip.duration ? [time] : [])))];

  useEffect(() => {
    if (visible && assetId && audible) useWaveformStore.getState().load(assetId);
  }, [visible, assetId, audible]);

  return (
    <div data-clip-id={clip.id} className="group absolute top-0" style={{ left, width, height }}>
      <button
        type="button"
        data-clip-button
        aria-pressed={selected}
        aria-label={`${name}, ${formatDuration(clip.duration)}, starts at ${formatDuration(clip.start)}${clip.reversed ? ', reversed' : ''}`}
        className={cx(
          'absolute inset-0 cursor-text rounded-md border -outline-offset-2',
          selected && 'border-ink',
          isDrawn
            ? selected ? 'bg-visual/25' : 'border-visual/50 bg-visual/12 group-hover:bg-visual/18'
            : picture
            ? selected ? 'bg-video/25' : 'border-video/50 bg-video/12 group-hover:bg-video/18'
            : selected ? 'bg-audio/25' : 'border-audio/50 bg-audio/12 group-hover:bg-audio/18',
        )}
      />
      {visible && (
        <>
          {/* Dragging the title bar moves the clip. */}
          <div
            data-grip={locked ? undefined : ('move' satisfies Grip)}
            className={cx(
              'absolute inset-x-0 top-0 overflow-clip rounded-t-md select-none',
              isDrawn ? 'bg-visual/20' : picture ? 'bg-video/20' : 'bg-audio/20',
              locked ? 'pointer-events-none' : 'cursor-grab touch-none active:cursor-grabbing',
            )}
            style={{ height: TITLE_HEIGHT }}
          >
            <span
              className="sticky left-0 block w-fit max-w-[min(100%,90vw)] truncate px-2 text-[12px] leading-6"
            >
              {clip.reversed && '◀ '}
              {name}
            </span>
          </div>
          {picture && (
            <span className="pointer-events-none absolute" style={{ left: from, top: TITLE_HEIGHT }}>
              <FilmstripCanvas clip={clip} {...picture} from={from} to={to} zoom={zoom} height={pictureHeight} />
            </span>
          )}
          {audible && <span className="pointer-events-none absolute text-audio" style={{ left: from, top: TITLE_HEIGHT + pictureHeight }}>
            {entry?.status === 'ready' ? (
              <WaveformCanvas
                waveform={entry.waveform}
                clip={clip}
                from={from / zoom}
                zoom={zoom}
                width={to - from}
                height={bodyHeight - pictureHeight}
              />
            ) : (
              <span className={cx('block truncate px-2 text-[12px]', entry?.status === 'failed' ? 'text-danger' : 'text-muted')} style={{ maxWidth: to - from }}>
                {entry?.status === 'failed'
                  ? entry.message
                  : `Reading sound… ${entry?.progress ? `${Math.round(entry.progress * 100)}%` : ''}`}
              </span>
            )}
          </span>}
          {audible && <VolumeEnvelope clip={clip} from={from} to={to} zoom={zoom} top={TITLE_HEIGHT + pictureHeight} height={bodyHeight - pictureHeight} locked={locked} />}
          {marks.map((time) => (
            <span key={time} data-testid="keyframe" aria-hidden="true" className="pointer-events-none absolute bottom-1 size-2 -translate-x-1/2 rotate-45 border border-bg bg-ink" style={{ left: microsToSeconds(time) * zoom }} />
          ))}
          {!locked && width >= MIN_WIDTH_FOR_HANDLES && (
            <>
              <TrimHandle grip="trim-start" selected={selected} />
              <TrimHandle grip="trim-end" selected={selected} />
              {audible && <FadeHandle grip="fade-in" x={Math.min(width - 12, microsToSeconds(clip.fadeIn) * zoom)} selected={selected} />}
              {audible && <FadeHandle grip="fade-out" x={Math.max(0, width - 12 - microsToSeconds(clip.fadeOut) * zoom)} selected={selected} />}
            </>
          )}
        </>
      )}
    </div>
  );
});

// Handles are for pointers only. The Clip panel offers the same with fields that work from a keyboard.
function TrimHandle({ grip, selected }: { grip: Grip; selected: boolean }) {
  return (
    <span
      data-grip={grip}
      className={cx(
        'absolute inset-y-0 z-1 w-2 cursor-ew-resize touch-none after:absolute after:inset-y-6 after:left-0.75 after:w-0.5 after:rounded-full after:bg-ink/70 pointer-coarse:w-4',
        grip === 'trim-start' ? 'left-0' : 'right-0',
        !selected && 'after:opacity-0 group-hover:after:opacity-100',
      )}
    />
  );
}

function FadeHandle({ grip, x, selected }: { grip: Grip; x: number; selected: boolean }) {
  return (
    <span
      data-grip={grip}
      title={grip === 'fade-in' ? 'Drag to fade in' : 'Drag to fade out'}
      className={cx(
        'absolute z-2 size-3 cursor-ew-resize touch-none rounded-full border border-bg bg-ink before:absolute before:-inset-1 pointer-coarse:before:-inset-2.5',
        !selected && 'opacity-0 group-hover:opacity-100 pointer-coarse:pointer-events-none',
      )}
      style={{ left: x, top: TITLE_HEIGHT + 2 }}
    />
  );
}
