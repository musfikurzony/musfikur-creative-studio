import { FlipHorizontal2, FlipVertical2, RotateCcw, RotateCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { buttonClass } from '@/components/ui/buttonStyles';
import { cx } from '@/components/ui/cx';
import { Tip } from '@/components/ui/Tip';
import { ValueSlider } from '@/components/ui/ValueSlider';
import type { Project } from '@/core/project/schema';
import { cropSide, PLAIN_PICTURE, type Placement } from '@/core/timeline/placement';
import type { Clip } from '@/core/timeline/timeline';
import { usePreviewStore } from '@/stores/previewStore';
import { placeClip } from './placeClip';

const SIDES = [
  ['left', 'Crop left'],
  ['right', 'Crop right'],
  ['top', 'Crop top'],
  ['bottom', 'Crop bottom'],
] as const;

const percent = (value: number) => `${Math.round(value * 100)}%`;

/** Where the picture of the selected clip goes on the canvas. */
export function PictureProperties({ project, clip }: { project: Project; clip: Clip }) {
  const draft = usePreviewStore((state) => state.draft);
  const picture = draft?.clipId === clip.id ? draft.picture : clip.picture;
  const save = (label: string, change: (before: Placement) => Partial<Placement>) => placeClip(project.id, clip.id, label, change);
  const slider = (label: string, value: number, [min, max, step]: [number, number, number], initial: number, format: (value: number) => string, change: (value: number, before: Placement) => Partial<Placement>, log = false) => (
    <ValueSlider
      key={label}
      {...{ label, value, min, max, step, initial, format, log }}
      onPreview={(next) => usePreviewStore.getState().setDraft({ clipId: clip.id, picture: { ...picture, ...change(next, picture) } })}
      onCommit={(next) => save(label, (before) => change(next, before))}
    />
  );
  const { fit, flipX, flipY } = clip.picture;
  const changed = JSON.stringify(clip.picture) !== JSON.stringify(PLAIN_PICTURE);

  return (
    <section aria-label="Picture" className="grid gap-3 border-y border-line py-4">
      <div className="flex items-center justify-between">
        <h3 className="font-medium">Picture</h3>
        {changed && (
          <button type="button" className={buttonClass('ghost', 'md', 'h-8 px-2 text-[13px]')} onClick={() => void save('Reset picture', () => PLAIN_PICTURE)}>
            <RotateCcw size={14} aria-hidden="true" /> Reset
          </button>
        )}
      </div>
      <div role="group" aria-label="Size on the canvas" className="grid grid-cols-2 rounded-md border border-line p-0.5 text-[13px]">
        {(['contain', 'cover'] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={fit === value}
            className={cx('h-8 rounded-sm pointer-coarse:h-10', fit === value ? 'bg-line font-medium text-ink' : 'text-muted')}
            onClick={() => void save(value === 'contain' ? 'Fit' : 'Fill', () => ({ fit: value }))}
          >
            {value === 'contain' ? 'Fit inside' : 'Fill canvas'}
          </button>
        ))}
      </div>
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
      {slider('Size', picture.scale, [0.05, 10, 0.01], 1, percent, (scale) => ({ scale }), true)}
      {slider('Left and right', picture.x, [-1, 1, 0.01], 0, percent, (x) => ({ x }))}
      {slider('Up and down', picture.y, [-1, 1, 0.01], 0, percent, (y) => ({ y }))}
      {slider('Rotation', picture.angle, [-180, 180, 1], 0, (angle) => `${Math.round(angle * 10) / 10}°`, (angle) => ({ angle }))}
      {slider('Opacity', picture.opacity, [0, 1, 0.01], 1, percent, (opacity) => ({ opacity }))}
      {SIDES.map(([side, label]) => slider(label, picture.crop[side], [0, 0.95, 0.01], 0, percent, (value, { crop }) => ({ crop: cropSide(crop, side, value) })))}
    </section>
  );
}

function IconButton({ label, pressed, onClick, children }: { label: string; pressed?: boolean; onClick(): void; children: ReactNode }) {
  return (
    <Tip label={label}>
      <button type="button" aria-label={label} aria-pressed={pressed} className={buttonClass('secondary', 'icon', 'aria-pressed:bg-line')} onClick={onClick}>
        {children}
      </button>
    </Tip>
  );
}
