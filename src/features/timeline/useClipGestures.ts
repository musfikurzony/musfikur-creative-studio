import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { Project } from '@/core/project/schema';
import { moveClip, setFade, trackLane, trimClip, type EditResult } from '@/core/timeline/edit';
import { withCrossfades } from '@/core/timeline/lane';
import { clipEnd, type Clip } from '@/core/timeline/timeline';
import { micros, secondsToMicros } from '@/core/time/micros';
import { useEditorStore } from '@/stores/editorStore';
import { usePlaybackStore } from '@/stores/playbackStore';
import { applyEdit } from './editCommands';

/** What a press on part of a clip does. Set as data-grip on the element. Anything else selects time. */
export type Grip = 'move' | 'trim-start' | 'trim-end' | 'fade-in' | 'fade-out';

type Recipe = (project: Project) => EditResult;

interface Gesture {
  grip: Grip | 'range';
  clip: Clip | undefined;
  pointerX: number;
  time: number;
  dragging: boolean;
  recipe?: Recipe;
}

const LABELS: Record<Grip, string> = {
  move: 'Move',
  'trim-start': 'Trim',
  'trim-end': 'Trim',
  'fade-in': 'Fade in',
  'fade-out': 'Fade out',
};
/** Smaller movements are clicks. */
const DRAG_THRESHOLD = 4;
const SNAP_PIXELS = 8;
const EDGE_SCROLL = 24;

interface Options {
  project: Project;
  zoom: number;
  viewport: HTMLElement | null;
  onDragStart(): void;
}

/** Moving, trimming and fading clips, and selecting time, with a mouse, pen or finger. */
export function useClipGestures({ project, zoom, viewport, onDragStart }: Options) {
  const gesture = useRef<Gesture>(undefined);
  const wasDragged = useRef(false);
  /** The project as it would be if the pointer were released now. */
  const [draft, setDraft] = useState<Project>();
  const [active, setActive] = useState(false);

  const cancel = () => {
    if (gesture.current?.grip === 'range') useEditorStore.getState().selectRange(undefined);
    gesture.current = undefined;
    setDraft(undefined);
    setActive(false);
  };

  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      cancel();
    };
    document.addEventListener('keydown', onKeyDown, { capture: true });
    return () => document.removeEventListener('keydown', onKeyDown, { capture: true });
  }, [active]);

  const timeAt = (clientX: number) =>
    viewport ? Math.max(0, secondsToMicros((clientX - viewport.getBoundingClientRect().left + viewport.scrollLeft) / zoom)) : 0;

  /** The closest edge or playhead within reach, or the time itself. */
  function snap(time: number, ignore: Clip | undefined): number {
    const edges = project.clips.flatMap((clip) => (clip.id === ignore?.id ? [] : [clip.start, clipEnd(clip)]));
    const reach = (SNAP_PIXELS / zoom) * 1e6;
    let best = time;
    for (const edge of [0, usePlaybackStore.getState().getPosition(), ...edges]) {
      if (Math.abs(edge - time) <= reach && (best === time || Math.abs(edge - time) < Math.abs(best - time))) best = edge;
    }
    return best;
  }

  function recipeFor({ grip, clip, time }: Gesture, now: number): Recipe | undefined {
    if (!clip || grip === 'range') return undefined;
    const { id } = clip;
    if (grip === 'move') {
      const wanted = clip.start + now - time;
      const byStart = snap(wanted, clip);
      const byEnd = snap(wanted + clip.duration, clip) - clip.duration;
      // Snap whichever end is closer to something.
      const start = byStart === wanted || (byEnd !== wanted && Math.abs(byEnd - wanted) < Math.abs(byStart - wanted)) ? byEnd : byStart;
      return (p) => moveClip(p, id, start);
    }
    if (grip === 'trim-start') return (p) => trimClip(p, id, 'start', snap(clip.start + now - time, clip));
    if (grip === 'trim-end') return (p) => trimClip(p, id, 'end', snap(clipEnd(clip) + now - time, clip));
    if (grip === 'fade-in') return (p) => setFade(p, id, 'fadeIn', clip.fadeIn + now - time);
    return (p) => setFade(p, id, 'fadeOut', clip.fadeOut - (now - time));
  }

  const handlers = {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      wasDragged.current = false;
      if (event.button !== 0 || gesture.current) return;
      const target = event.target as HTMLElement;
      const grip = target.closest<HTMLElement>('[data-grip]')?.dataset['grip'] as Grip | undefined;
      // On a touch screen, dragging across the waveform scrolls the timeline.
      if (!grip && event.pointerType === 'touch') return;
      const clipId = target.closest<HTMLElement>('[data-clip-id]')?.dataset['clipId'];
      const stored = project.clips.find((clip) => clip.id === clipId);
      const clip = stored && withCrossfades(trackLane(project, stored.trackId)).find((c) => c.id === clipId);
      gesture.current = { grip: grip ?? 'range', clip, pointerX: event.clientX, time: timeAt(event.clientX), dragging: false };
    },

    onPointerMove(event: PointerEvent<HTMLElement>) {
      const current = gesture.current;
      if (!current) return;
      if (!current.dragging) {
        if (Math.abs(event.clientX - current.pointerX) < DRAG_THRESHOLD) return;
        current.dragging = true;
        event.currentTarget.setPointerCapture(event.pointerId);
        setActive(true);
        onDragStart();
        if (current.clip && current.grip !== 'range') useEditorStore.getState().selectClip(current.clip.id);
      }
      if (viewport) {
        const { left, right } = viewport.getBoundingClientRect();
        if (event.clientX > right - EDGE_SCROLL) viewport.scrollBy({ left: 30 });
        else if (event.clientX < left + EDGE_SCROLL) viewport.scrollBy({ left: -30 });
      }
      const now = timeAt(event.clientX);
      if (current.grip === 'range') {
        const [start, end] = [current.time, snap(now, undefined)].sort((a, b) => a - b) as [number, number];
        useEditorStore.getState().selectRange(end > start ? { start: micros(start), end: micros(end) } : undefined);
        return;
      }
      const recipe = recipeFor(current, now);
      if (!recipe) return;
      current.recipe = recipe;
      setDraft(recipe(project).project);
    },

    onPointerUp() {
      const current = gesture.current;
      gesture.current = undefined;
      setActive(false);
      if (!current?.dragging) return;
      wasDragged.current = true;
      if (current.grip === 'range') {
        const { range } = useEditorStore.getState();
        if (range) usePlaybackStore.getState().seek(range.start);
      } else if (current.recipe) {
        // The draft stays until the edit is saved, so the clip does not jump back for a moment.
        void applyEdit(project.id, LABELS[current.grip], current.recipe).finally(() => setDraft(undefined));
      }
    },

    onPointerCancel: cancel,
  };

  return { draft, handlers, /** Whether the click that just arrived is the end of a drag. */ wasDragged };
}
