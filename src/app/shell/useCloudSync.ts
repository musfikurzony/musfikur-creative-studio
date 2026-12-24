import { useEffect } from 'react';
import { useCloudStore } from '@/stores/cloudStore';
import { useProjectStore } from '@/stores/projectStore';

const AFTER_AN_EDIT = 4_000;
const EVERY = 2 * 60_000;

/** Syncs when something may have changed here or elsewhere. Does nothing without an account. */
export function useCloudSync() {
  const userId = useCloudStore((state) => state.user?.id);

  useEffect(() => {
    if (!userId) return;
    const sync = () => void useCloudStore.getState().sync();
    let timer: number | undefined;
    const soon = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(sync, AFTER_AN_EDIT);
    };
    const whenVisible = () => document.visibilityState === 'visible' && sync();
    // Leaving the page is the last chance to send what was just changed.
    const onVisibility = () => sync();

    sync();
    const stopWatching = useProjectStore.subscribe((state, before) => {
      if (state.library.projects !== before.library.projects) soon();
    });
    const interval = window.setInterval(whenVisible, EVERY);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', sync);
    return () => {
      stopWatching();
      window.clearTimeout(timer);
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', sync);
    };
  }, [userId]);
}
