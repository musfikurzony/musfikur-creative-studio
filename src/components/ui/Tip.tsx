import { Tooltip } from 'radix-ui';
import type { ReactElement } from 'react';

/** Tooltip for icon-only controls. The control still needs its own aria-label. */
export function Tip({ label, children }: { label: string; children: ReactElement }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          sideOffset={6}
          collisionPadding={8}
          className="z-50 rounded-sm border border-line-strong/60 bg-raised px-2 py-1 text-xs shadow-lg"
        >
          {label}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
