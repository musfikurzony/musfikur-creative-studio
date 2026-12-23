import { useEffect } from 'react';
import type { Project } from '@/core/project/schema';
import { MICROS_PER_SECOND, type Micros } from '@/core/time/micros';
import { useEditorStore } from '@/stores/editorStore';
import { usePlaybackStore } from '@/stores/playbackStore';
import { toggleRecording } from '@/features/recording/recordShortcut';
import { useRecordingStore } from '@/stores/recordingStore';
import { runCommand } from './editCommands';
import { stepFrame } from './stepFrame';

interface Options {
  project: Project;
  duration: Micros;
  seek(position: number): void;
  setEdge(edge: 'start' | 'end'): void;
  zoomIn(): void;
  zoomOut(): void;
}

/** Things that use the keys themselves. */
const TYPING = 'input:not([type=checkbox]), select, textarea, [contenteditable], [role=dialog], [role=alertdialog], [role=menu]';
const PRESSABLE = 'button:not([data-clip-button]), a, summary, audio, video, input';

export const isTyping = (event: KeyboardEvent): boolean => event.target instanceof Element && event.target.closest(TYPING) !== null;

export function useTimelineKeys({ project, duration, seek, setEdge, zoomIn, zoomOut }: Options) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.defaultPrevented || isTyping(event)) return;
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      const control = event.ctrlKey || event.metaKey;
      if (key === 'r' && !control) {
        event.preventDefault();
        if (!event.repeat) toggleRecording(project.id);
        return;
      }
      // Jumping or editing would pull the project away from under the recording.
      if (useRecordingStore.getState().status !== 'idle') return;
      const target = event.target instanceof Element ? event.target : document.body;
      // Resizing a panel with the arrow keys must not move the playhead as well.
      if (target.closest('[role=separator]')) return;
      const step = (event.shiftKey ? 5 : 1) * MICROS_PER_SECOND;
      const { toggle, getPosition } = usePlaybackStore.getState();
      const { selectRange, selectClip } = useEditorStore.getState();
      const command = (id: Parameters<typeof runCommand>[0]) => () => void runCommand(id, project);
      const hasText = !(window.getSelection()?.isCollapsed ?? true);

      const withControl: Partial<Record<string, () => void>> = {
        x: command('cut'),
        c: hasText ? undefined : command('copy'),
        v: command('paste'),
        d: command('duplicate'),
        a: () => selectRange(duration > 0 ? { start: 0 as Micros, end: duration } : undefined),
      };
      const plain: Partial<Record<string, () => void>> = {
        ' ': target.closest(PRESSABLE) ? undefined : toggle,
        Home: () => seek(0),
        End: () => seek(duration),
        ArrowLeft: () => seek(getPosition() - step),
        ArrowRight: () => seek(getPosition() + step),
        '+': zoomIn,
        '=': zoomIn,
        '-': zoomOut,
        s: command('split'),
        Delete: command('delete'),
        Backspace: command('delete'),
        ',': () => stepFrame(project, -1),
        '.': () => stepFrame(project, 1),
        '[': () => setEdge('start'),
        ']': () => setEdge('end'),
        Escape: () => selectClip(undefined),
      };
      const mayRepeat = ['ArrowLeft', 'ArrowRight', '+', '=', '-', ',', '.'].includes(key);
      const action = control ? withControl[key] : duration > 0 ? plain[key] : undefined;
      if (!action) return;
      event.preventDefault();
      if (!event.repeat || mayRepeat) action();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [project, duration, seek, setEdge, zoomIn, zoomOut]);
}
