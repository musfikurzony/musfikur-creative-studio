import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { Project } from '@/core/project/schema';
import { moveClip, moveGainKey, setFade, trackLane, trimClip, type EditResult } from '@/core/timeline/edit';
import { withCrossfades } from '@/core/timeline/lane';
import { gridStep } from '@/core/timeline/ruler';
import { clipEnd, type Clip, type Track } from '@/core/timeline/timeline';
import { micros, secondsToMicros } from '@/core/time/micros';
import { useEditorStore } from '@/stores/editorStore';
import { usePlaybackStore } from '@/stores/playbackStore';
import { useProjectStore } from '@/stores/projectStore';
import { useUiStore } from '@/stores/uiStore';
import { applyEdit } from './editCommands';
import { dbPerPixel } from './envelope';

/** What a press on part of a clip does. Set as data-grip on the element. Anything else selects time. */
export type Grip = 'move' | 'trim-start' | 'trim-end' | 'fade-in' | 'fade-out' | 'gain-key';

type Recipe = (project: Project) => EditResult;

interface Gesture {
  grip: Grip | 'range';
  clip: Clip | undefined;
  trackId: string | undefined;
  pointerX: number;
  pointerY: number;
  time: number;
  dragging: boolean;
  /** The volume point that is dragged. */
  point?: { time: number; value: number };
  recipe?: Recipe;
}

const LABELS: Record<Grip, string> = {
  move: 'Move',
  'trim-start': 'Trim',
  'trim-end': 'Trim',
  'fade-in': 'Fade in',
  'fade-out': 'Fade out',
  'gain-key': 'Volume point',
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
  /** The track under a point on the screen. */
  trackAt(clientY: number): Track | undefined;
}

/** Moving, trimming and fading clips, and selecting time, with a mouse, pen or finger. */
export function useClipGestures({ project, zoom, viewport, onDragStart, trackAt }: Options) {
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
    const grid = gridStep(zoom);
    const reach = (SNAP_PIXELS / zoom) * 1e6;
    let best = time;
    if (useUiStore.getState().snapToGrid) edges.push(micros(Math.round(Math.round(time / (grid * 1e6)) * grid * 1e6)));
    for (const edge of [0, usePlaybackStore.getState().getPosition(), ...edges]) {
      if (Math.abs(edge - time) <= reach && (best === time || Math.abs(edge - time) < Math.abs(best - time))) best = edge;
    }
    return best;
  }

  function recipeFor({ grip, clip, time, point, pointerY }: Gesture, now: number, clientY: number, track: Track | undefined): Recipe | undefined {
    if (!clip || grip === 'range') return undefined;
    const { id } = clip;
    if (grip === 'move') {
      const wanted = clip.start + now - time;
      const byStart = snap(wanted, clip);
      const byEnd = snap(wanted + clip.duration, clip) - clip.duration;
      // Snap whichever end is closer to something.
      const start = byStart === wanted || (byEnd !== wanted && Math.abs(byEnd - wanted) < Math.abs(byStart - wanted)) ? byEnd : byStart;
      // A locked track or one of another kind cannot take the clip, so it stays where it was.
      const own = project.tracks.find((t) => t.id === clip.trackId);
      const trackId = track && !track.locked && track.kind === own?.kind ? track.id : clip.trackId;
      return (p) => moveClip(p, id, start, trackId);
    }
    if (grip === 'trim-start') return (p) => trimClip(p, id, 'start', snap(clip.start + now - time, clip));
    if (grip === 'trim-end') return (p) => trimClip(p, id, 'end', snap(clipEnd(clip) + now - time, clip));
    if (grip === 'gain-key') return point && ((p) => moveGainKey(p, id, point.time, { time: point.time + now - time, value: point.value - (clientY - pointerY) * dbPerPixel(viewport, id) }));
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
      const { keyTime, keyValue } = target.dataset;
      const point = keyTime === undefined ? {} : { point: { time: Number(keyTime), value: Number(keyValue) } };
      gesture.current = { ...point, grip: grip ?? 'range', clip, trackId: trackAt(event.clientY)?.id, pointerX: event.clientX, pointerY: event.clientY, time: timeAt(event.clientX), dragging: false };
    },

    onPointerMove(event: PointerEvent<HTMLElement>) {
      const current = gesture.current;
      if (!current) return;
      if (!current.dragging) {
        const isFar = Math.abs(event.clientX - current.pointerX) >= DRAG_THRESHOLD || Math.abs(event.clientY - current.pointerY) >= 2 * DRAG_THRESHOLD;
        if (!isFar) return;
        current.dragging = true;
        event.currentTarget.setPointerCapture(event.pointerId);
        setActive(true);
        onDragStart();
        if (current.clip && current.grip !== 'range') useEditorStore.getState().selectClip(current.clip.id, current.clip.trackId);
      }
      if (viewport) {
        const { left, right, top, bottom } = viewport.getBoundingClientRect();
        if (event.clientX > right - EDGE_SCROLL) viewport.scrollBy({ left: 30 });
        else if (event.clientX < left + EDGE_SCROLL) viewport.scrollBy({ left: -30 });
        if (current.grip === 'move') {
          if (event.clientY > bottom - EDGE_SCROLL) viewport.scrollBy({ top: 12 });
          else if (event.clientY < top + EDGE_SCROLL) viewport.scrollBy({ top: -12 });
        }
      }
      const now = timeAt(event.clientX);
      if (current.grip === 'range') {
        const [start, end] = [current.time, snap(now, undefined)].sort((a, b) => a - b) as [number, number];
        useEditorStore.getState().selectRange(end > start ? { start: micros(start), end: micros(end) } : undefined, current.trackId);
        return;
      }
      const recipe = recipeFor(current, now, event.clientY, trackAt(event.clientY));
      if (!recipe) return;
      current.recipe = recipe;
      try {
        setDraft(recipe(project).project);
      } catch {
        // Refused, for example because the track is locked. Letting go shows the reason.
      }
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
        const { clip } = current;
        void applyEdit(project.id, LABELS[current.grip], current.recipe).finally(() => {
          setDraft(undefined);
          const { current: open } = useProjectStore.getState();
          const moved = open.status === 'ready' && open.project.clips.find((c) => c.id === clip?.id);
          if (moved) useEditorStore.getState().selectClip(moved.id, moved.trackId);
        });
      }
    },

    onPointerCancel: cancel,
  };

  return { draft, handlers, /** Whether the click that just arrived is the end of a drag. */ wasDragged };
}
