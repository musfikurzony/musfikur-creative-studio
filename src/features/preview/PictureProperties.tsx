import { ChevronLeft, ChevronRight, FlipHorizontal2, FlipVertical2, RotateCcw, RotateCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { buttonClass } from '@/components/ui/buttonStyles';
import { cx } from '@/components/ui/cx';
import { Section } from '@/components/ui/Section';
import { SelectField } from '@/components/ui/SelectField';
import { Tip } from '@/components/ui/Tip';
import { ValueSlider } from '@/components/ui/ValueSlider';
import type { Project } from '@/core/project/schema';
import { cropSide, PLAIN_PICTURE, type Placement } from '@/core/timeline/placement';
import { resetPicture, setEasing } from '@/core/timeline/edit';
import { keyAt, placementAt, type PictureProperty } from '@/core/timeline/keys';
import { micros } from '@/core/time/micros';
import { applyEdit } from '@/features/timeline/editCommands';
import { usePlaybackStore } from '@/stores/playbackStore';
import { KeyframeButton } from './KeyframeButton';
import { usePlayhead } from './usePlayhead';
import type { Clip } from '@/core/timeline/timeline';
import { usePreviewStore } from '@/stores/previewStore';
import { draftPicture, placeClip, saveDraft } from './placeClip';

const SIDES = [
  ['left', 'Crop left'],
  ['right', 'Crop right'],
  ['top', 'Crop top'],
  ['bottom', 'Crop bottom'],
] as const;

const FITS = { contain: 'Fit inside', cover: 'Fill canvas', original: 'Own size' } as const;
/** Keyframes this close to the playhead are where it already is. */
const KEY_REACH = 8_000;

const percent = (value: number) => `${Math.round(value * 100)}%`;

/** Where the picture of the selected clip goes on the canvas. */
export function PictureProperties({ project, clip }: { project: Project; clip: Clip }) {
  const draft = usePreviewStore((state) => state.draft);
  const isMoving = clip.keys.some((key) => key.property !== 'gain');
  const playhead = usePlayhead(true);
  const at = Math.max(0, Math.min(clip.duration - 1, playhead - clip.start));
  const picture = (draft?.clipId === clip.id ? draft.change.picture : undefined) ?? placementAt(clip, at);
  const save = (label: string, change: (before: Placement) => Partial<Placement>) => placeClip(project.id, clip.id, label, change);
  const slider = (label: string, value: number, [min, max, step]: [number, number, number], initial: number, format: (value: number) => string, change: (value: number, before: Placement) => Partial<Placement>, log = false, property?: PictureProperty) => (
    <ValueSlider
      key={label}
      {...{ label, value, min, max, step, initial, format, log }}
      extra={property && <KeyframeButton {...{ project, clip, property, playhead }} name={label} />}
      onPreview={(next) => draftPicture(clip, { ...picture, ...change(next, picture) })}
      onCommit={(next) => save(label, (before) => change(next, before))}
    />
  );
  const { fit, flipX, flipY } = clip.picture;
  const isText = clip.text !== null;
  const changed = isMoving || JSON.stringify(clip.picture) !== JSON.stringify(isText ? { ...PLAIN_PICTURE, fit: 'original' } : PLAIN_PICTURE);
  const marks = [...new Set(clip.keys.flatMap((key) => (key.property !== 'gain' && key.time >= 0 && key.time < clip.duration ? [key.time] : [])))];
  const here = clip.keys.find((key) => key.property !== 'gain' && keyAt(clip.keys, key.property, at) === key);
  const goTo = (time: number | undefined) => time !== undefined && usePlaybackStore.getState().seek(micros(clip.start + time));
  const [previous, next] = [marks.findLast((time) => time < at - KEY_REACH), marks.find((time) => time > at + KEY_REACH)];

  return (
    <Section
      title="Picture"
      initiallyOpen
      action={
        changed && (
          <button type="button" className={buttonClass('ghost', 'md', 'h-8 px-2 text-[13px]')} onClick={() => void saveDraft(project.id, 'Reset picture', (p) => resetPicture(p, clip.id))}>
            <RotateCcw size={14} aria-hidden="true" /> Reset
          </button>
        )
      }
    >
      {!isText && <div role="group" aria-label="Size on the canvas" className="grid grid-cols-3 rounded-md border border-line p-0.5 text-[13px]">
        {(['contain', 'cover', 'original'] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={fit === value}
            className={cx('h-8 rounded-sm pointer-coarse:h-10', fit === value ? 'bg-line font-medium text-ink' : 'text-muted')}
            onClick={() => void save(FITS[value], () => ({ fit: value }))}
          >
            {FITS[value]}
          </button>
        ))}
      </div>}
      <div className="flex gap-1.5">
        <IconButton label="Rotate 90°" onClick={() => void save('Rotate', (before) => ({ turns: (before.turns + 1) % 4 }))}>
          <RotateCw size={16} aria-hidden="true" />
        </IconButton>
        <IconButton label="Mirror" pressed={flipX} onClick={() => void save('Mirror', () => ({ flipX: !flipX }))}>
          <FlipVertical2 size={16} aria-hidden="true" />
        </IconButton>
        <IconButton label="Turn upside down" pressed={flipY} onClick={() => void save('Turn upside down', () => ({ flipY: !flipY }))}>
          <FlipHorizontal2 size={16} aria-hidden="true" />
        </IconButton>
      </div>
      {slider('Size', picture.scale, [0.05, 10, 0.01], 1, percent, (scale) => ({ scale }), true, 'scale')}
      {slider('Left and right', picture.x, [-1, 1, 0.01], 0, percent, (x) => ({ x }), false, 'x')}
      {slider('Up and down', picture.y, [-1, 1, 0.01], 0, percent, (y) => ({ y }), false, 'y')}
      {slider('Rotation', picture.angle, [-180, 180, 1], 0, (angle) => `${Math.round(angle * 10) / 10}°`, (angle) => ({ angle }), false, 'angle')}
      {slider('Opacity', picture.opacity, [0, 1, 0.01], 1, percent, (opacity) => ({ opacity }), false, 'opacity')}
      {isMoving && (
        <div role="group" aria-label="Keyframes" className="flex items-end gap-1.5">
          <IconButton label="Previous keyframe" disabled={previous === undefined} onClick={() => goTo(previous)}>
            <ChevronLeft size={16} aria-hidden="true" />
          </IconButton>
          <IconButton label="Next keyframe" disabled={next === undefined} onClick={() => goTo(next)}>
            <ChevronRight size={16} aria-hidden="true" />
          </IconButton>
          {here ? (
            <div className="min-w-0 flex-1">
              <SelectField
                label="Movement after this keyframe"
                value={here.easing}
                options={[['smooth', 'Smooth'], ['linear', 'Steady'], ['hold', 'Jump']] as const}
                onChange={(easing) => easing && void applyEdit(project.id, 'Movement', (p) => setEasing(p, clip.id, usePlaybackStore.getState().getPosition(), easing))}
              />
            </div>
          ) : (
            <p className="flex-1 text-[13px] text-muted">Changing a value with a blue diamond sets a keyframe here.</p>
          )}
        </div>
      )}
      {!isText && SIDES.map(([side, label]) => slider(label, picture.crop[side], [0, 0.95, 0.01], 0, percent, (value, { crop }) => ({ crop: cropSide(crop, side, value) })))}
    </Section>
  );
}

function IconButton({ label, pressed, disabled, onClick, children }: { label: string; pressed?: boolean; disabled?: boolean; onClick(): void; children: ReactNode }) {
  return (
    <Tip label={label}>
      <button type="button" aria-label={label} aria-pressed={pressed} disabled={disabled} className={buttonClass('secondary', 'icon', 'aria-pressed:bg-line')} onClick={onClick}>
        {children}
      </button>
    </Tip>
  );
}
