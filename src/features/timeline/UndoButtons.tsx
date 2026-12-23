import { Redo2, Undo2 } from 'lucide-react';
import { useEffect } from 'react';
import { buttonClass } from '@/components/ui/buttonStyles';
import { Tip } from '@/components/ui/Tip';
import { useProjectStore } from '@/stores/projectStore';
import { stepHistory } from './editCommands';
import { isTyping } from './useTimelineKeys';

export function UndoButtons() {
  const { past, future } = useProjectStore((state) => state.history);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || isTyping(event)) return;
      const key = event.key.toLowerCase();
      const direction = key === 'z' ? (event.shiftKey ? 'redo' : 'undo') : key === 'y' ? 'redo' : undefined;
      if (!direction) return;
      event.preventDefault();
      void stepHistory(direction);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const undone = past.at(-1)?.label.toLowerCase();
  const redone = future[0]?.label.toLowerCase();
  return (
    <div className="flex shrink-0 items-center">
      <Tip label={undone ? `Undo ${undone} (Ctrl+Z)` : 'Nothing to undo'}>
        <button type="button" aria-label="Undo" disabled={!undone} className={buttonClass('ghost', 'icon')} onClick={() => void stepHistory('undo')}>
          <Undo2 size={17} aria-hidden="true" />
        </button>
      </Tip>
      <Tip label={redone ? `Redo ${redone} (Ctrl+Y)` : 'Nothing to redo'}>
        <button type="button" aria-label="Redo" disabled={!redone} className={buttonClass('ghost', 'icon')} onClick={() => void stepHistory('redo')}>
          <Redo2 size={17} aria-hidden="true" />
        </button>
      </Tip>
    </div>
  );
}
