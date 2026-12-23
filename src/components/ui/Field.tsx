import { useId, useState, type ReactNode } from 'react';

interface FieldProps {
  label: string;
  error?: string | undefined;
  children(props: { id: string; 'aria-invalid': boolean; 'aria-describedby': string | undefined }): ReactNode;
}

export function Field({ label, error, children }: FieldProps) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 block text-[13px] text-muted">
        {label}
      </label>
      {children({ id, 'aria-invalid': Boolean(error), 'aria-describedby': error ? errorId : undefined })}
      {error && (
        <p id={errorId} role="alert" className="mt-1.5 text-[13px] text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

interface NumberFieldProps {
  label: string;
  value: number;
  validate(value: number): string | undefined;
  onCommit(value: number): void;
  /** Shows a decimal point on phone keyboards. */
  decimal?: boolean;
}

/** Commits when the user leaves the field or presses Enter, not on every keystroke. */
export function NumberField({ label, value, validate, onCommit, decimal }: NumberFieldProps) {
  const [draft, setDraft] = useState<string>();
  const [error, setError] = useState<string>();

  function commit(): boolean {
    if (draft === undefined) return error === undefined;
    const next = draft.trim() === '' ? Number.NaN : Number(draft);
    const problem = validate(next);
    setError(problem);
    if (problem) return false;
    setDraft(undefined);
    if (next !== value) onCommit(next);
    return true;
  }

  return (
    <Field label={label} error={error}>
      {(props) => (
        <input
          {...props}
          className="field tabular-nums"
          inputMode={decimal ? 'decimal' : 'numeric'}
          value={draft ?? String(value)}
          onChange={(event) => {
            setDraft(event.target.value);
            setError(undefined);
          }}
          onBlur={commit}
          onKeyDown={(event) => {
            // Stop Enter from submitting the form around an invalid number.
            if (event.key === 'Enter' && !commit()) event.preventDefault();
          }}
        />
      )}
    </Field>
  );
}
