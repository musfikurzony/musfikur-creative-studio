import { RotateCcw } from 'lucide-react';
import { useRef } from 'react';
import { buttonClass } from '@/components/ui/buttonStyles';
import { ColorField } from '@/components/ui/ColorField';
import { Section } from '@/components/ui/Section';
import { SelectField } from '@/components/ui/SelectField';
import { ValueSlider } from '@/components/ui/ValueSlider';
import { MAX_CUBE_BYTES, parseCube } from '@/core/color/cube';
import { COLOR_CONTROLS, filterChange, FILTERS, isPlainLook, PLAIN_KEY, type Look } from '@/core/color/look';
import type { Project } from '@/core/project/schema';
import { addLut, applyLookToTrack, setLook } from '@/core/timeline/edit';
import type { Clip } from '@/core/timeline/timeline';
import { applyEdit } from '@/features/timeline/editCommands';
import { errorMessage } from '@/stores/errorMessage';
import { notify } from '@/stores/notificationStore';
import { usePreviewStore } from '@/stores/previewStore';
import { draftClip, saveDraft } from './placeClip';

let supported: boolean | undefined;
const hasWebGl = () => (supported ??= typeof OffscreenCanvas !== 'undefined' && new OffscreenCanvas(1, 1).getContext('webgl2') !== null);

const signed = (value: number) => `${value > 0 ? '+' : ''}${Math.round(value * 100)}`;
const percent = (value: number) => `${Math.round(value * 100)}%`;

/** Colors, sharpness and green screen of the selected picture. */
export function LookProperties({ project, clip }: { project: Project; clip: Clip }) {
  const picker = useRef<HTMLInputElement>(null);
  const draft = usePreviewStore((state) => state.draft);
  const look = (draft?.clipId === clip.id ? draft.change.look : undefined) ?? clip.look;
  const save = (label: string, change: (before: Look) => Partial<Look>) => saveDraft(project.id, label, (p) => setLook(p, clip.id, change));
  const slider = (label: string, value: number, range: [number, number], format: (value: number) => string, change: (value: number, before: Look) => Partial<Look>, initial = 0) => (
    <ValueSlider
      key={label}
      {...{ label, value, format, initial }}
      min={range[0]}
      max={range[1]}
      step={0.01}
      onPreview={(next) => draftClip(clip.id, { look: { ...look, ...change(next, look) } })}
      onCommit={(next) => save(label, (before) => change(next, before))}
    />
  );

  async function loadLut(file: File | undefined) {
    if (!file) return;
    try {
      if (file.size > MAX_CUBE_BYTES) throw new Error('This file is too large for a .cube file.');
      const table = parseCube(await file.text());
      await applyEdit(project.id, 'Color file', (p) => addLut(p, clip.id, table.title ?? file.name.replace(/\.cube$/i, ''), table));
    } catch (error) {
      notify({ tone: 'error', title: 'The color file wasn’t loaded', detail: errorMessage(error) });
    }
  }

  const { key, lut } = look;
  const filter = FILTERS.find((candidate) => Object.entries(filterChange(candidate.look)).every(([name, value]) => clip.look[name as keyof Look] === value));
  const plainColors = isPlainLook({ ...clip.look, blur: 0, sharpen: 0, key: null, lut: null });
  if (!hasWebGl()) {
    return (
      <Section title="Color">
        <p className="text-[13px] text-muted">Color effects need WebGL 2, which is switched off or missing in this browser.</p>
      </Section>
    );
  }
  return (
    <>
      <Section
        title="Color"
        active={!plainColors || clip.look.lut !== null}
        action={
          (!plainColors || clip.look.lut) && (
            <button type="button" className={buttonClass('ghost', 'md', 'h-8 px-2 text-[13px]')} onClick={() => void save('Reset colors', () => ({ ...filterChange({}), lut: null }))}>
              <RotateCcw size={14} aria-hidden="true" /> Reset
            </button>
          )
        }
      >
        <SelectField
          label="Filter"
          value={filter?.name ?? (plainColors ? '' : 'own')}
          options={[['', 'None'], ...(!filter && !plainColors ? [['own', 'Your own settings'] as const] : []), ...FILTERS.map(({ name }) => [name, name] as const)]}
          onChange={(value) => void save('Filter', () => filterChange(FILTERS.find(({ name }) => name === value)?.look ?? {}))}
        />
        {COLOR_CONTROLS.map(([name, label]) =>
          name === 'exposure'
            ? slider(label, look.exposure, [-3, 3], (value) => `${value > 0 ? '+' : ''}${value.toFixed(2)}`, (exposure) => ({ exposure }))
            : slider(label, look[name], [-1, 1], signed, (value) => ({ [name]: value })),
        )}
        {slider('Two-color tone', look.tone, [0, 1], percent, (tone) => ({ tone }))}
        {look.tone > 0 && (
          <>
            <ColorField label="Dark parts" value={look.shadowColor} onPreview={(shadowColor) => draftClip(clip.id, { look: { ...look, shadowColor } })} onCommit={(shadowColor) => save('Tone', () => ({ shadowColor }))} />
            <ColorField label="Light parts" value={look.highlightColor} onPreview={(highlightColor) => draftClip(clip.id, { look: { ...look, highlightColor } })} onCommit={(highlightColor) => save('Tone', () => ({ highlightColor }))} />
          </>
        )}
        <SelectField
          label="Color file (LUT)"
          value={lut?.id ?? ''}
          options={[['', 'None'], ...project.luts.map(({ id, name }) => [id, name] as const)]}
          onChange={(id) => void save('Color file', () => ({ lut: id ? { id, amount: 1 } : null }))}
        />
        {lut && slider('Strength', lut.amount, [0, 1], percent, (amount, before) => ({ lut: before.lut && { ...before.lut, amount } }), 1)}
        <button type="button" className={buttonClass('secondary', 'md', 'h-8 w-full')} onClick={() => picker.current?.click()}>
          Load a .cube file
        </button>
        <input
          ref={picker}
          type="file"
          hidden
          accept=".cube"
          data-testid="lut-picker"
          onChange={(event) => {
            void loadLut(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
        <button type="button" className={buttonClass('ghost', 'md', 'h-8 w-full')} onClick={() => void applyEdit(project.id, 'Colors on track', (p) => applyLookToTrack(p, clip.id))}>
          Use these colors on the whole track
        </button>
      </Section>
      <Section title="Blur and sharpen" active={clip.look.blur > 0 || clip.look.sharpen > 0}>
        {slider('Blur', look.blur, [0, 1], percent, (blur) => ({ blur }))}
        {look.blur === 0 && slider('Sharpen', look.sharpen, [0, 1], percent, (sharpen) => ({ sharpen }))}
      </Section>
      <Section title="Green screen" active={clip.look.key !== null}>
        <label className="flex cursor-pointer items-center gap-2.5">
          <input type="checkbox" className="size-4 accent-video" checked={clip.look.key !== null} onChange={() => void save('Green screen', (before) => ({ key: before.key ? null : PLAIN_KEY }))} />
          Make one color transparent
        </label>
        {key && (
          <>
            <ColorField label="Color to remove" value={key.color} onPreview={(color) => draftClip(clip.id, { look: { ...look, key: { ...key, color } } })} onCommit={(color) => save('Green screen', (before) => ({ key: before.key && { ...before.key, color } }))} />
            {([['similarity', 'Range'], ['softness', 'Soft edge'], ['spill', 'Remove color cast']] as const).map(([name, label]) =>
              slider(label, key[name], [0, 1], percent, (value, before) => ({ key: before.key && { ...before.key, [name]: value } }), PLAIN_KEY[name]),
            )}
          </>
        )}
      </Section>
    </>
  );
}

