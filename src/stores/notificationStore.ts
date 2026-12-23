import { create } from 'zustand';

export interface Notification {
  id: number;
  tone: 'info' | 'error';
  title: string;
  detail?: string;
}

interface NotificationState {
  notifications: Notification[];
  notify(notification: Omit<Notification, 'id'>): void;
  dismiss(id: number): void;
}

let nextId = 1;

export const useNotificationStore = create<NotificationState>()((set) => ({
  notifications: [],
  // Keep the newest few, so a repeating failure cannot fill the screen.
  notify: (notification) =>
    set((state) => ({ notifications: [...state.notifications, { ...notification, id: nextId++ }].slice(-3) })),
  dismiss: (id) => set((state) => ({ notifications: state.notifications.filter((n) => n.id !== id) })),
}));

export const notify = useNotificationStore.getState().notify;
