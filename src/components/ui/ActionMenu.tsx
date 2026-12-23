import { EllipsisVertical, type LucideIcon } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import type { Ref } from 'react';
import { buttonClass } from './buttonStyles';
import { cx } from './cx';

export interface MenuAction {
  label: string;
  icon: LucideIcon;
  danger?: boolean;
  onSelect(): void;
}

/** The three-dot menu on cards and rows. */
export function ActionMenu({ label, actions, ref }: { label: string; actions: MenuAction[]; ref?: Ref<HTMLButtonElement> }) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger ref={ref} aria-label={label} className={buttonClass('ghost', 'icon')}>
        <EllipsisVertical size={17} aria-hidden="true" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={4}
          className="z-40 min-w-40 rounded-md border border-line-strong/60 bg-raised p-1 shadow-xl"
        >
          {actions.map(({ label: text, icon: Icon, danger, onSelect }) => (
            <DropdownMenu.Item
              key={text}
              onSelect={onSelect}
              className={cx(
                'flex h-9 cursor-pointer items-center gap-2.5 rounded-sm px-2.5 outline-none data-highlighted:bg-line pointer-coarse:h-11',
                danger && 'text-danger',
              )}
            >
              <Icon size={15} aria-hidden="true" /> {text}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
