import { ChevronDown } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { useUiStore } from '@/stores/uiStore';
import { cx } from './cx';

interface Props {
  title: string;
  /** Beside the title, such as a reset button. */
  action?: ReactNode;
  /** Whether it is open until the user decides otherwise. */
  initiallyOpen?: boolean;
  /** Marks a closed section that holds something. */
  active?: boolean;
  children: ReactNode;
}

/** A part of a side panel that can be folded away. Remembers whether it was open. */
export function Section({ title, action, initiallyOpen = false, active = false, children }: Props) {
  const open = useUiStore((state) => state.openSections[title] ?? initiallyOpen);
  const setOpen = useUiStore((state) => state.setSectionOpen);
  const id = useId();
  return (
    <section aria-label={title} className="border-t border-line py-2">
      <div className="flex min-h-9 items-center justify-between gap-2">
        <h3 className="min-w-0 flex-1">
          <button type="button" aria-expanded={open} aria-controls={id} className="flex h-9 w-full items-center gap-1.5 text-left font-medium pointer-coarse:h-11" onClick={() => setOpen(title, !open)}>
            <ChevronDown size={15} aria-hidden="true" className={cx('shrink-0 text-muted transition-transform', !open && '-rotate-90')} />
            {title}
            {active && !open && <span className="ml-1 size-1.5 rounded-full bg-video" aria-label="In use" role="img" />}
          </button>
        </h3>
        {open && action}
      </div>
      {open && (
        <div id={id} className="grid gap-3 pt-1 pb-2">
          {children}
        </div>
      )}
    </section>
  );
}
