import { buttonClass } from '@/components/ui/buttonStyles';
import { ColorField } from '@/components/ui/ColorField';
import { Section } from '@/components/ui/Section';
import { SelectField } from '@/components/ui/SelectField';
import { ValueSlider } from '@/components/ui/ValueSlider';
import { WordsField } from '@/components/ui/WordsField';
import type { Project } from '@/core/project/schema';
import { FONT_IDS, FONT_NAMES } from '@/core/text/text';
import { hasSound, type Clip } from '@/core/timeline/timeline';
import { shownTracks } from '@/core/timeline/tracks';
import { fitToProject, setVisual } from '@/core/visualizer/edit';
import { paramOf, templateOf, TEMPLATES } from '@/core/visualizer/registry';
import { FFT_SIZES, PLAIN_VISUAL, type VisualSettings } from '@/core/visualizer/settings';
import type { TemplateParam } from '@/core/visualizer/template';
import { draftClip, saveDraft } from '@/features/preview/placeClip';
import { applyEdit } from '@/features/timeline/editCommands';
import { usePreviewStore } from '@/stores/previewStore';
import { LyricsEditor } from './LyricsEditor';

const percent = (value: number) => `${Math.round(value * 100)}%`;
const hertz = (value: number) => (value >= 1000 ? `${Number((value / 1000).toPrecision(3))} kHz` : `${Math.round(value)} Hz`);
const FORMATS: Record<TemplateParam['as'], (value: number) => string> = {
  percent,
  number: String,
  seconds: (value) => `${value} s`,
  milliseconds: (value) => `${value} ms`,
  switch: String,
};
const COLOR_NAMES = ['First color', 'Middle color', 'Last color'] as const;

/** Design, colors and hearing of the selected visualizer. */
export function VisualProperties({ project, clip, visual: saved }: { project: Project; clip: Clip; visual: VisualSettings }) {
  const draft = usePreviewStore((state) => state.draft);
  const visual = (draft?.clipId === clip.id ? draft.change.visual : undefined) ?? saved;
  const template = templateOf(saved.template);
  const uses = template?.uses ?? [];
  type Change = (before: VisualSettings) => Partial<VisualSettings>;
  const save = (label: string, change: Change) => saveDraft(project.id, label, (p) => setVisual(p, clip.id, change));
  const show = (change: Change) => draftClip(clip.id, { visual: { ...visual, ...change(visual) } });
  const slider = (label: string, value: number, [min, max, step]: [number, number, number], initial: number, format: (value: number) => string, change: (value: number) => Change, log = false) => (
    <ValueSlider key={label} {...{ label, value, min, max, step, initial, format, log }} onPreview={(next) => show(change(next))} onCommit={(next) => save(label, change(next))} />
  );
  const withParam = (key: string) => (value: number): Change => (before) => ({ params: { ...before.params, [key]: value } });
  const withColor = (index: number, color: string): Change => (before) => ({ colors: before.colors.map((old, i) => (i === index ? color : old)) as VisualSettings['colors'] });
  const tracks = shownTracks(project).filter((track) => project.clips.some((other) => other.trackId === track.id && hasSound(other)));
  const images = project.assets.filter(({ kind }) => kind === 'image');

  return (
    <>
      <Section title="Design" initiallyOpen>
        <SelectField
          label="Kind"
          value={saved.template}
          options={[...(template ? [] : [[saved.template, 'From a newer version'] as const]), ...TEMPLATES.map(({ id, name }) => [id, name] as const)]}
          onChange={(id) => id && void save('Design', () => ({ template: id, params: {} }))}
        />
        {uses.includes('image') &&
          (images.length > 0 ? (
            <SelectField label="Image" value={saved.imageId ?? ''} options={[['', 'None'], ...images.map(({ id, name }) => [id, name] as const)]} onChange={(id) => void save('Image', () => ({ imageId: id || null }))} />
          ) : (
            <p className="text-[13px] text-muted">Import an image in Tools to show it in the middle.</p>
          ))}
        {uses.includes('words') && (
          <WordsField content={saved.words.content} maxLength={500} onShow={(content) => show(({ words }) => ({ words: { ...words, content } }))} onSave={(content) => save('Text', ({ words }) => ({ words: { ...words, content } }))} />
        )}
        {uses.includes('words') && (
          <SelectField label="Typeface" value={saved.words.font} options={FONT_IDS.map((id) => [id, FONT_NAMES[id]] as const)} onChange={(font) => font && void save('Typeface', ({ words }) => ({ words: { ...words, font } }))} />
        )}
        {template?.params.map((spec) =>
          spec.as === 'switch' ? (
            <label key={spec.key} className="flex cursor-pointer items-center gap-2.5">
              <input
                type="checkbox"
                className="size-4 accent-video"
                checked={paramOf(saved, spec.key) === 1}
                onChange={() => void save(spec.label, (before) => ({ params: { ...before.params, [spec.key]: paramOf(before, spec.key) === 1 ? 0 : 1 } }))}
              />
              {spec.label}
            </label>
          ) : (
            slider(spec.label, paramOf(visual, spec.key), [spec.min, spec.max, spec.step], spec.initial, FORMATS[spec.as], withParam(spec.key))
          ),
        )}
        <button type="button" className={buttonClass('ghost', 'md', 'h-8 w-full')} onClick={() => void applyEdit(project.id, 'Length', (p) => fitToProject(p, clip.id))}>
          Make as long as the project
        </button>
      </Section>
      {uses.includes('lines') && <LyricsEditor project={project} clip={clip} visual={saved} />}
      <Section title="Colors and movement" initiallyOpen>
        {COLOR_NAMES.map((label, index) => (
          <ColorField key={label} label={label} value={visual.colors[index] ?? '#ffffff'} onPreview={(color) => show(withColor(index, color))} onCommit={(color) => save('Color', withColor(index, color))} />
        ))}
        {uses.includes('colorBy') && (
          <SelectField label="Colors follow" value={saved.colorBy} options={[['position', 'The place'], ['level', 'How loud it is']] as const} onChange={(colorBy) => colorBy && void save('Colors', () => ({ colorBy }))} />
        )}
        {slider('Glow', visual.glow, [0, 1, 0.01], PLAIN_VISUAL.glow, percent, (glow) => () => ({ glow }))}
        {slider('Animation speed', visual.speed, [0, 4, 0.05], 1, percent, (speed) => () => ({ speed }))}
      </Section>
      <Section title="Reaction to sound" initiallyOpen>
        <SelectField
          label="Listens to"
          value={tracks.some(({ id }) => id === saved.source) ? (saved.source ?? '') : ''}
          options={[['', 'Everything'], ...tracks.map(({ id, name }) => [id, name] as const)]}
          onChange={(id) => void save('Listens to', () => ({ source: id || null }))}
        />
        {slider('Bass', visual.bass, [0, 3, 0.05], 1, percent, (bass) => () => ({ bass }))}
        {slider('Midrange', visual.mid, [0, 3, 0.05], 1, percent, (mid) => () => ({ mid }))}
        {slider('Treble', visual.treble, [0, 3, 0.05], 1, percent, (treble) => () => ({ treble }))}
        {slider('Smoothness', visual.smoothing, [0, 1, 0.01], 0.5, percent, (smoothing) => () => ({ smoothing }))}
        {slider('Lowest sound', visual.low, [20, 2000, 1], PLAIN_VISUAL.low, hertz, (low) => () => ({ low }), true)}
        {slider('Highest sound', visual.high, [2500, 20_000, 10], PLAIN_VISUAL.high, hertz, (high) => () => ({ high }), true)}
        <SelectField
          label="Detail (FFT size)"
          value={String(saved.fftSize)}
          options={FFT_SIZES.map((size) => [String(size), `${size}${size === 1024 ? ', fastest reaction' : size === 16384 ? ', finest low tones' : ''}`] as const)}
          onChange={(value) => void save('Detail', () => ({ fftSize: FFT_SIZES.find((size) => String(size) === value) ?? PLAIN_VISUAL.fftSize }))}
        />
      </Section>
    </>
  );
}
