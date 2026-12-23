import { X } from 'lucide-react';
import { Toast } from 'radix-ui';
import { buttonClass } from '@/components/ui/buttonStyles';
import { useNotificationStore } from '@/stores/notificationStore';

export function Toasts() {
  const { notifications, dismiss } = useNotificationStore();
  return (
    <Toast.Provider swipeDirection="right">
      {notifications.map(({ id, tone, title, detail }) => (
        <Toast.Root
          key={id}
          type={tone === 'error' ? 'foreground' : 'background'}
          duration={tone === 'error' ? 10_000 : 4_000}
          onOpenChange={(open) => !open && dismiss(id)}
          className="flex items-start gap-3 rounded-lg border border-line-strong/60 bg-raised py-2 pr-2 pl-4 shadow-xl"
        >
          <div className="min-w-0 flex-1 py-1">
            <Toast.Title className={tone === 'error' ? 'font-medium text-danger' : 'font-medium'}>{title}</Toast.Title>
            {detail && <Toast.Description className="mt-0.5 text-[13px] text-muted">{detail}</Toast.Description>}
          </div>
          <Toast.Close aria-label="Dismiss" className={buttonClass('ghost', 'icon')}>
            <X size={16} aria-hidden="true" />
          </Toast.Close>
        </Toast.Root>
      ))}
      <Toast.Viewport className="fixed right-4 bottom-18 z-50 flex w-[min(360px,calc(100vw-32px))] flex-col gap-2 lg:bottom-4" />
    </Toast.Provider>
  );
}
