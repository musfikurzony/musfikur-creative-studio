import { useEffect, useRef, useState } from 'react';
import { Field } from './Field';

/** Saved after a pause in typing, so that a reload loses nothing. */
const SAVE_AFTER_MS = 900;

interface Props {
  content: string;
  maxLength: number;
  onShow(content: string): void;
  onSave(content: string): Promise<void>;
}

/** Text that is shown while it is typed and saved a moment later. */
export function WordsField({ content, maxLength, onShow, onSave }: Props) {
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
          maxLength={maxLength}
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
