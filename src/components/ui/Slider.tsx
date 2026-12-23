import { Slider as Primitive } from 'radix-ui';
import { useRef, useState } from 'react';
import { cx } from './cx';

interface Props {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  /** Double-clicking goes back to this value. */
  initial: number;
  format(value: number): string;
  /** Called while dragging, to preview. */
  onPreview?(value: number): void;
  /** Called once the user lets go. The slider keeps its own value until this is done. */
  onCommit(value: number): Promise<unknown>;
  /** Where the coloured part starts. Defaults to the left end. */
  origin?: number | undefined;
  className?: string;
}

export function Slider({ label, value, min, max, step, initial, format, onPreview, onCommit, origin = min, className }: Props) {
  const [draft, setDraft] = useState<number>();
  const latest = useRef(0);
  const shown = draft ?? value;
  const percent = (v: number) => ((v - min) / (max - min)) * 100;
  const [from, to] = [percent(origin), percent(shown)].sort((a, b) => a - b) as [number, number];
  const commit = (next: number) => {
    setDraft(next);
    const id = ++latest.current;
    // An older save finishing must not pull the slider back.
    void onCommit(next).finally(() => id === latest.current && setDraft(undefined));
  };
  return (
    <Primitive.Root
      min={min}
      max={max}
      step={step}
      value={[shown]}
      onValueChange={([next = value]) => {
        latest.current += 1;
        setDraft(next);
        onPreview?.(next);
      }}
      onValueCommit={([next = value]) => commit(next)}
      onDoubleClick={() => {
        onPreview?.(initial);
        commit(initial);
      }}
      title={`${label}: ${format(shown)}. Double-click to reset.`}
      className={cx('relative flex h-8 cursor-pointer touch-none items-center select-none pointer-coarse:h-11', className)}
    >
      <Primitive.Track className="relative h-1 grow rounded-full bg-line-strong/60">
        <span className="absolute inset-y-0 rounded-full bg-muted" style={{ left: `${from}%`, width: `${to - from}%` }} />
      </Primitive.Track>
      <Primitive.Thumb
        aria-label={label}
        aria-valuetext={format(shown)}
        className="block size-3 rounded-full bg-ink before:absolute before:-inset-2 pointer-coarse:size-4"
      />
    </Primitive.Root>
  );
}
