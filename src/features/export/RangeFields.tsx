import { Field, NumberField } from '@/components/ui/Field';
import { secondsToMicros } from '@/core/time/micros';

export interface Part {
  start: number;
  end: number;
}

const MIN_SECONDS = 0.01;

/** The whole project or a part of it. */
export function RangeFields({ end, part, onChange }: { end: number; part: Part | undefined; onChange(part: Part | undefined): void }) {
  return (
    <>
      <Field label="How much">
        {(props) => (
          <select {...props} className="field" value={part ? 'part' : 'all'} onChange={(event) => onChange(event.target.value === 'part' ? { start: 0, end } : undefined)}>
            <option value="all">Whole project</option>
            <option value="part">Only a part</option>
          </select>
        )}
      </Field>
      {part && (
        <>
          <NumberField
            decimal
            label="From (seconds)"
            value={part.start / 1e6}
            validate={(value) => (value >= 0 && value <= part.end / 1e6 - MIN_SECONDS ? undefined : 'Enter a time before the end.')}
            onCommit={(value) => onChange({ ...part, start: secondsToMicros(value) })}
          />
          <NumberField
            decimal
            label="To (seconds)"
            value={part.end / 1e6}
            validate={(value) => (value >= part.start / 1e6 + MIN_SECONDS && value <= end / 1e6 ? undefined : `Enter a time after the start, up to ${end / 1e6}.`)}
            onCommit={(value) => onChange({ ...part, end: secondsToMicros(value) })}
          />
        </>
      )}
    </>
  );
}
