import { ArrowDown, ArrowUp, Eye, EyeOff, GripVertical, Lock, LockOpen, Trash2 } from 'lucide-react';
import { useRef, type PointerEvent, type ReactNode } from 'react';
import { ActionMenu } from '@/components/ui/ActionMenu';
import { buttonClass } from '@/components/ui/buttonStyles';
import { cx } from '@/components/ui/cx';
import { Slider } from '@/components/ui/Slider';
import { Tip } from '@/components/ui/Tip';
import type { Project } from '@/core/project/schema';
import { MAX_VOLUME, MIN_VOLUME } from '@/core/timeline/mix';
import type { Track } from '@/core/timeline/timeline';
import { moveTrack, removeTrack, tracksOf, updateTrack } from '@/core/timeline/tracks';
import { useEditorStore } from '@/stores/editorStore';
import { usePlaybackStore } from '@/stores/playbackStore';
import { applyEdit } from './editCommands';
import { formatPan, formatVolume } from './formatMix';

interface Props {
  project: Project;
  track: Track;
  active: boolean;
  width: number;
  /** Which track is under a point on the screen. */
  trackAt(clientY: number): Track | undefined;
  /** Shows where the track would go while it is dragged. */
  onDropTarget(trackId: string | undefined): void;
}

/** A track's name and mixing controls. Stays in view while the timeline scrolls sideways. */
export function TrackHeader({ project, track, active, width, trackAt, onDropTarget }: Props) {
  const tracks = tracksOf(project, track.kind);
  const isText = track.kind === 'text';
  const index = tracks.indexOf(track);
  const dragging = useRef(false);
  const change = (label: string, next: Partial<Track>) => applyEdit(project.id, label, (p) => updateTrack(p, track.id, next));
  const preview = (next: Partial<Track>) =>
    usePlaybackStore.getState().setTracks(project.tracks.map((t) => (t.id === track.id ? { ...t, ...next } : t)));
  const move = (to: number) => void applyEdit(project.id, 'Move track', (p) => moveTrack(p, track.id, to));

  // Tracks only change places with their own kind.
  const targetAt = (clientY: number) => {
    const target = trackAt(clientY);
    return target?.kind === track.kind ? target : undefined;
  };

  const drag = {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      if (event.button !== 0) return;
      dragging.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      if (dragging.current) onDropTarget(targetAt(event.clientY)?.id);
    },
    onPointerUp(event: PointerEvent<HTMLElement>) {
      if (!dragging.current) return;
      dragging.current = false;
      onDropTarget(undefined);
      const target = targetAt(event.clientY);
      if (target && target.id !== track.id) move(tracks.indexOf(target));
    },
    onPointerCancel() {
      dragging.current = false;
      onDropTarget(undefined);
    },
  };

  return (
    <div
      role="group"
      aria-label={`${track.name} controls`}
      className="sticky left-0 z-5 flex items-center gap-1 pr-2 pb-1"
      style={{ width: width || undefined }}
      onPointerDownCapture={() => useEditorStore.getState().selectTrack(track.id)}
    >
      <span
        aria-hidden="true"
        className={cx('flex h-8 w-5 shrink-0 items-center text-muted', tracks.length > 1 ? 'cursor-grab touch-none active:cursor-grabbing' : 'invisible')}
        {...drag}
      >
        <GripVertical size={14} />
      </span>
      <input
        key={track.name}
        aria-label="Track name"
        defaultValue={track.name}
        maxLength={40}
        className={cx(
          'h-7 w-24 min-w-14 truncate rounded-sm border border-transparent bg-transparent px-1 text-[13px] hover:border-line-strong focus:border-line-strong',
          active ? 'font-semibold text-ink' : 'text-muted',
        )}
        onKeyDown={(event) => {
          if (event.key === 'Escape') event.currentTarget.value = track.name;
          if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur();
        }}
        onBlur={(event) => {
          const name = event.currentTarget.value.trim();
          if (name && name !== track.name) void change('Rename track', { name });
          else event.currentTarget.value = track.name;
        }}
      />
      {track.kind !== 'audio' && (
        <Toggle label={isText ? 'Hide text' : 'Hide picture'} pressed={track.hidden} className="aria-pressed:bg-danger aria-pressed:text-bg" onClick={() => void change(isText ? 'Hide text' : 'Hide picture', { hidden: !track.hidden })}>
          {track.hidden ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
        </Toggle>
      )}
      {!isText && <Toggle label="Mute" pressed={track.muted} className="aria-pressed:bg-danger aria-pressed:text-bg" onClick={() => void change('Mute', { muted: !track.muted })}>
        M
      </Toggle>}
      {!isText && <Toggle label="Solo" hint="Hear only this track" pressed={track.solo} className="aria-pressed:bg-audio aria-pressed:text-bg" onClick={() => void change('Solo', { solo: !track.solo })}>
        S
      </Toggle>}
      <Toggle label="Lock" hint="Protect from changes" pressed={track.locked} className="aria-pressed:bg-line aria-pressed:text-ink" onClick={() => void change('Lock', { locked: !track.locked })}>
        {track.locked ? <Lock size={13} aria-hidden="true" /> : <LockOpen size={13} aria-hidden="true" />}
      </Toggle>
      {!isText && <><Slider
        label="Volume"
        className="ml-2 w-28 min-w-12 shrink"
        value={track.volume}
        min={MIN_VOLUME}
        max={MAX_VOLUME}
        step={0.5}
        initial={0}
        format={formatVolume}
        onPreview={(volume) => preview({ volume })}
        onCommit={(volume) => change('Volume', { volume })}
      />
      <span className="ml-1 hidden w-14 text-[12px] text-muted tabular-nums sm:block">{formatVolume(track.volume)}</span>
      <span aria-hidden="true" className="ml-1 text-[11px] text-muted max-sm:hidden">
        L
      </span>
      <Slider
        label="Pan"
        className="w-16 min-w-10 shrink"
        value={track.pan}
        min={-1}
        max={1}
        step={0.05}
        initial={0}
        origin={0}
        format={formatPan}
        onPreview={(pan) => preview({ pan })}
        onCommit={(pan) => change('Pan', { pan })}
      />
      <span aria-hidden="true" className="text-[11px] text-muted max-sm:hidden">
        R
      </span></>}
      <ActionMenu
        label={`Actions for ${track.name}`}
        actions={[
          ...(index > 0 ? [{ label: 'Move up', icon: ArrowUp, onSelect: () => move(index - 1) }] : []),
          ...(index < tracks.length - 1 ? [{ label: 'Move down', icon: ArrowDown, onSelect: () => move(index + 1) }] : []),
          { label: 'Delete track', icon: Trash2, danger: true, onSelect: () => void applyEdit(project.id, 'Delete track', (p) => removeTrack(p, track.id)) },
        ]}
      />
    </div>
  );
}

function Toggle({ label, hint = label, pressed, className, onClick, children }: { label: string; hint?: string; pressed: boolean; className: string; onClick(): void; children: ReactNode }) {
  return (
    <Tip label={hint}>
      <button type="button" aria-label={label} aria-pressed={pressed} className={buttonClass('ghost', 'icon', cx('size-7 text-[12px] pointer-coarse:size-9', className))} onClick={onClick}>
        {children}
      </button>
    </Tip>
  );
}
