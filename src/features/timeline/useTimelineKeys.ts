import { useEffect } from 'react';
import { MICROS_PER_SECOND, type Micros } from '@/core/time/micros';
import { usePlaybackStore } from '@/stores/playbackStore';

interface Options {
  enabled: boolean;
  duration: Micros;
  seek(position: number): void;
  removeSelected: (() => void) | undefined;
  zoomIn(): void;
  zoomOut(): void;
}

/** Things that use these keys themselves. */
const TYPING = 'input, select, textarea, [contenteditable], [role=dialog], [role=alertdialog], [role=menu]';
const PRESSABLE = 'button:not([data-clip-id]), a, summary, audio, video';

export function useTimelineKeys({ enabled, duration, seek, removeSelected, zoomIn, zoomOut }: Options) {
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
      const target = event.target instanceof Element ? event.target : document.body;
      if (target.closest(TYPING)) return;
      const step = (event.shiftKey ? 5 : 1) * MICROS_PER_SECOND;
      const { toggle, getPosition } = usePlaybackStore.getState();
      const actions: Partial<Record<string, () => void>> = {
        ' ': target.closest(PRESSABLE) || event.repeat ? undefined : toggle,
        Home: () => seek(0),
        End: () => seek(duration),
        ArrowLeft: () => seek(getPosition() - step),
        ArrowRight: () => seek(getPosition() + step),
        '+': zoomIn,
        '=': zoomIn,
        '-': zoomOut,
        Delete: event.repeat ? undefined : removeSelected,
        Backspace: event.repeat ? undefined : removeSelected,
      };
      // Resizing a panel with the arrow keys must not move the playhead as well.
      if (target.closest('[role=separator]')) return;
      const action = actions[event.key];
      if (!action) return;
      event.preventDefault();
      action();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [enabled, duration, seek, removeSelected, zoomIn, zoomOut]);
}
