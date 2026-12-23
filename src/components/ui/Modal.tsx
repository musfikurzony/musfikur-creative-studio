import { Dialog } from 'radix-ui';
import type { ReactNode, RefObject } from 'react';
import { cx } from './cx';

interface ModalProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  title: string;
  description?: string;
  /** Use for actions that cannot be undone. */
  alert?: boolean;
  /** For dialogs that are mostly for reading: larger, and does not jump into the first field. */
  wide?: boolean;
  /** Focused after closing. Needed when the dialog was opened from a menu, whose items are gone by then. */
  returnFocus: RefObject<HTMLElement | null>;
  children: ReactNode;
}

export function Modal({ open, onOpenChange, title, description, alert, wide, returnFocus, children }: ModalProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60" />
        <Dialog.Content
          onOpenAutoFocus={(event) => {
            if (!wide) return;
            event.preventDefault();
            (event.currentTarget as HTMLElement).focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            returnFocus.current?.focus();
          }}
          role={alert ? 'alertdialog' : 'dialog'}
          {...(description ? {} : { 'aria-describedby': undefined })}
          className={cx(
            wide ? 'w-[min(560px,calc(100vw-32px))]' : 'w-[min(420px,calc(100vw-32px))]',
            'fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-32px)] -translate-1/2 overflow-y-auto rounded-lg outline-none border border-line-strong/60 bg-surface p-5 shadow-2xl',
          )}
        >
          <Dialog.Title className="text-base font-semibold break-words">{title}</Dialog.Title>
          {description && <Dialog.Description className="mt-1.5 text-muted">{description}</Dialog.Description>}
          <div className="mt-4">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
