import { useState, type ReactNode } from 'react';
import { Slider } from './Slider';

interface Props {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  initial: number;
  /** Equal distances multiply the value. For frequencies and times. */
  log?: boolean;
  format(value: number): string;
  /** Next to the name, such as a keyframe button. */
  extra?: ReactNode;
  onPreview?(value: number): void;
  onCommit(value: number): Promise<unknown>;
}

const LOG_STEPS = 200;

/** A slider with its name and value above it. */
export function ValueSlider({ label, value, min, max, step, initial, log, format, extra, onPreview, onCommit }: Props) {
  const [draft, setDraft] = useState<number>();
  const toPosition = (v: number) => (log ? (Math.log(v / min) / Math.log(max / min)) * LOG_STEPS : v);
  const toValue = (position: number) => {
    if (!log) return position;
    const exact = min * (max / min) ** (position / LOG_STEPS);
    // Three digits are plenty: 1230 Hz, not 1234.56 Hz.
    const rounded = Number(exact.toPrecision(3));
    return Math.max(min, Math.min(max, Math.round(rounded / step) * step));
  };
  return (
    <div>
      <div className="flex items-center justify-between gap-3 text-[13px]">
        <span className="flex items-center gap-1 text-muted">
          {label}
          {extra}
        </span>
        <span className="tabular-nums">{format(draft ?? value)}</span>
      </div>
      <Slider
        label={label}
        value={toPosition(value)}
        min={log ? 0 : min}
        max={log ? LOG_STEPS : max}
        step={log ? 1 : step}
        initial={toPosition(initial)}
        origin={min < 0 && max > 0 ? 0 : undefined}
        format={(position) => format(toValue(position))}
        onPreview={(position) => {
          setDraft(toValue(position));
          onPreview?.(toValue(position));
        }}
        onCommit={(position) => onCommit(toValue(position)).finally(() => setDraft(undefined))}
      />
    </div>
  );
}
