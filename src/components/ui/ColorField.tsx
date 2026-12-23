import { useState } from 'react';

interface Props {
  label: string;
  value: string;
  onPreview?(value: string): void;
  onCommit(value: string): Promise<unknown>;
}

/** A color. The browser's picker reports every movement, but only the final choice is saved. */
export function ColorField({ label, value, onPreview, onCommit }: Props) {
  const [draft, setDraft] = useState<string>();
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 text-[13px]">
      <span className="text-muted">{label}</span>
      <input
        type="color"
        className="h-7 w-12 cursor-pointer rounded-sm border border-line-strong bg-bg p-0.5 pointer-coarse:h-10"
        value={draft ?? value}
        onInput={(event) => {
          setDraft(event.currentTarget.value);
          onPreview?.(event.currentTarget.value);
        }}
        ref={(input) => {
          // React's onChange fires on every movement. The browser's own event marks the end.
          if (!input) return;
          const commit = () => void onCommit(input.value).finally(() => setDraft(undefined));
          input.addEventListener('change', commit);
          return () => input.removeEventListener('change', commit);
        }}
      />
    </label>
  );
}
