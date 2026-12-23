import { AlignCenter, AlignLeft, AlignRight, Bold, Italic } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { buttonClass } from '@/components/ui/buttonStyles';
import { ColorField } from '@/components/ui/ColorField';
import { Field } from '@/components/ui/Field';
import { Section } from '@/components/ui/Section';
import { SelectField } from '@/components/ui/SelectField';
import { Tip } from '@/components/ui/Tip';
import { ValueSlider } from '@/components/ui/ValueSlider';
import type { Project } from '@/core/project/schema';
import { FONT_IDS, FONT_NAMES, MAX_TEXT, type TextStyle } from '@/core/text/text';
import { applyTextStyleToTrack, setText } from '@/core/timeline/edit';
import type { Clip } from '@/core/timeline/timeline';
import { draftClip, saveDraft } from '@/features/preview/placeClip';
import { applyEdit } from '@/features/timeline/editCommands';
import { usePreviewStore } from '@/stores/previewStore';

const percent = (value: number) => `${Math.round(value * 100)}%`;
const ALIGN = [
  ['left', 'Align left', AlignLeft],
  ['center', 'Center', AlignCenter],
  ['right', 'Align right', AlignRight],
] as const;
/** Saved after a pause in typing, so that a reload loses nothing. */
const SAVE_AFTER_MS = 900;

/** The words and letters of the selected text. */
export function TextProperties({ project, clip, text: saved }: { project: Project; clip: Clip; text: TextStyle }) {
  const draft = usePreviewStore((state) => state.draft);
  const text = (draft?.clipId === clip.id ? draft.change.text : undefined) ?? saved;
  const save = (label: string, change: Partial<TextStyle>) => saveDraft(project.id, label, (p) => setText(p, clip.id, change));
  const show = (change: Partial<TextStyle>) => draftClip(clip.id, { text: { ...text, ...change } });
  const slider = (label: string, value: number, [min, max, step]: [number, number, number], initial: number, change: (value: number) => Partial<TextStyle>, log = false) => (
    <ValueSlider {...{ label, value, min, max, step, initial, log }} format={percent} onPreview={(next) => show(change(next))} onCommit={(next) => save(label, change(next))} />
  );
  return (
    <Section title="Text" initiallyOpen>
      <Words content={saved.content} onShow={(content) => show({ content })} onSave={(content) => save('Text', { content })} />
      <div className="grid grid-cols-[1fr_auto] items-end gap-1.5">
        <SelectField label="Typeface" value={text.font} options={FONT_IDS.map((id) => [id, FONT_NAMES[id]] as const)} onChange={(font) => font && void save('Typeface', { font })} />
        <div className="flex gap-1.5">
          {([['bold', 'Bold', Bold], ['italic', 'Italic', Italic]] as const).map(([name, label, Icon]) => (
            <Tip key={name} label={label}>
              <button type="button" aria-label={label} aria-pressed={text[name]} className={buttonClass('secondary', 'icon', 'aria-pressed:bg-line')} onClick={() => void save(label, { [name]: !text[name] })}>
                <Icon size={16} aria-hidden="true" />
              </button>
            </Tip>
          ))}
        </div>
      </div>
      <div className="flex items-center justify-between gap-3">
        <div role="group" aria-label="Alignment" className="flex gap-1.5">
          {ALIGN.map(([align, label, Icon]) => (
            <Tip key={align} label={label}>
              <button type="button" aria-label={label} aria-pressed={text.align === align} className={buttonClass('secondary', 'icon', 'aria-pressed:bg-line')} onClick={() => void save(label, { align })}>
                <Icon size={16} aria-hidden="true" />
              </button>
            </Tip>
          ))}
        </div>
        <ColorField label="Color" value={text.color} onPreview={(color) => show({ color })} onCommit={(color) => save('Text color', { color })} />
      </div>
      {slider('Letter size', text.size, [0.01, 1, 0.001], 0.08, (size) => ({ size }), true)}
      {slider('Line spacing', text.lineHeight, [0.7, 3, 0.05], 1.2, (lineHeight) => ({ lineHeight }))}
      {slider('Break lines at', text.width, [0.05, 2, 0.01], 0.86, (width) => ({ width }))}
      {slider('Outline', text.outline.width, [0, 0.3, 0.01], 0, (width) => ({ outline: { ...text.outline, width } }))}
      {text.outline.width > 0 && <ColorField label="Outline color" value={text.outline.color} onPreview={(color) => show({ outline: { ...text.outline, color } })} onCommit={(color) => save('Outline', { outline: { ...text.outline, color } })} />}
      {slider('Shadow', text.shadow, [0, 1, 0.01], 0, (shadow) => ({ shadow }))}
      {slider('Box behind', text.box.opacity, [0, 1, 0.01], 0, (opacity) => ({ box: { ...text.box, opacity } }))}
      {text.box.opacity > 0 && <ColorField label="Box color" value={text.box.color} onPreview={(color) => show({ box: { ...text.box, color } })} onCommit={(color) => save('Box', { box: { ...text.box, color } })} />}
      <button type="button" className={buttonClass('ghost', 'md', 'h-8 w-full')} onClick={() => void applyEdit(project.id, 'Style on track', (p) => applyTextStyleToTrack(p, clip.id))}>
        Use this style on the whole track
      </button>
    </Section>
  );
}

function Words({ content, onShow, onSave }: { content: string; onShow(content: string): void; onSave(content: string): Promise<void> }) {
  const [draft, setDraft] = useState<string>();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Not saved yet. Read when the panel closes, after the last render. */
  const waiting = useRef<() => void>(undefined);
  const flush = () => {
    clearTimeout(timer.current);
    waiting.current?.();
    waiting.current = undefined;
  };
  useEffect(() => flush, []);
  return (
    <Field label="Words">
      {(props) => (
        <textarea
          {...props}
          rows={3}
          maxLength={MAX_TEXT}
          className="field h-auto resize-y py-2"
          value={draft ?? content}
          onChange={({ target: { value } }) => {
            setDraft(value);
            onShow(value);
            clearTimeout(timer.current);
            waiting.current = () => void onSave(value).then(() => setDraft((now) => (now === value ? undefined : now)));
            timer.current = setTimeout(flush, SAVE_AFTER_MS);
          }}
          onBlur={flush}
        />
      )}
    </Field>
  );
}
