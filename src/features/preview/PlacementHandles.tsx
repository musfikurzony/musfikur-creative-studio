import { RotateCw } from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { cx } from '@/components/ui/cx';
import { contains, geometryOf, MAX_SCALE, MIN_SCALE, normalAngle, type Placement, type Size } from '@/core/timeline/placement';
import type { Clip } from '@/core/timeline/timeline';
import type { VisiblePicture } from '@/services/video/PreviewPlayer';
import { useEditorStore } from '@/stores/editorStore';
import { usePreviewStore } from '@/stores/previewStore';
import { draftPicture, placeClip } from './placeClip';

interface Props {
  projectId: string;
  canvas: Size;
  clips: readonly Clip[];
  lockedTracks: ReadonlySet<string>;
  /** What is under the playhead, from back to front. */
  visible: readonly VisiblePicture[];
}

type Grip = 'move' | 'scale' | 'rotate';
const LABELS: Record<Grip, string> = { move: 'Move picture', scale: 'Resize picture', rotate: 'Rotate picture' };

interface Gesture {
  grip: Grip;
  clip: Clip;
  before: Placement;
  startX: number;
  startY: number;
  /** Middle of the picture on the screen. */
  middleX: number;
  middleY: number;
  /** One canvas pixel on the screen. */
  unit: number;
  change?: Partial<Placement>;
}

const CORNERS = ['-top-2 -left-2 cursor-nwse-resize', '-top-2 -right-2 cursor-nesw-resize', '-bottom-2 -left-2 cursor-nesw-resize', '-right-2 -bottom-2 cursor-nwse-resize'];
/** On the screen. Closer than this to the middle, a picture sticks to it. */
const SNAP_PIXELS = 6;
const SNAP_DEGREES = 3;
const DRAG_THRESHOLD = 3;

/** Inside a large picture, so that it is always in view. Beside a small one, such as a line of text, which it would cover. */
function rotateHandlePlace({ centerY, height }: { centerY: number; height: number }, canvas: Size): string {
  if (height > canvas.height * 0.35) return 'bottom-3';
  return centerY > canvas.height * 0.6 ? '-top-9' : '-bottom-9';
}

/** Lets the selected picture be moved, resized and turned in the preview. A click selects the picture under it. */
export function PlacementHandles({ projectId, canvas, clips, lockedTracks, visible }: Props) {
  const area = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture>(undefined);
  /** Whether the click that just arrived is the end of a drag. */
  const wasDragged = useRef(false);
  const [guides, setGuides] = useState({ x: false, y: false });
  const clipId = useEditorStore((state) => state.clipId);
  const draft = usePreviewStore((state) => state.draft);

  const placed = visible.flatMap(({ clipId: id, width, height, placement }) => {
    const clip = clips.find((c) => c.id === id);
    if (!clip) return [];
    const picture = (draft?.clipId === id ? draft.change.picture : undefined) ?? placement;
    return [{ clip, picture, geometry: geometryOf(canvas, { width, height }, picture) }];
  });
  const selected = placed.find(({ clip }) => clip.id === clipId);
  const locked = selected && lockedTracks.has(selected.clip.trackId);

  const cancel = () => {
    gesture.current = undefined;
    usePreviewStore.getState().setDraft(undefined);
    setGuides({ x: false, y: false });
  };
  useEffect(() => cancel, []);

  function start(event: PointerEvent<HTMLElement>) {
    wasDragged.current = false;
    const grip = ((event.target as HTMLElement).dataset['grip'] ?? 'move') as Grip;
    const box = area.current?.getBoundingClientRect();
    if (event.button !== 0 || !selected || locked || !box) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const unit = box.width / canvas.width;
    const { centerX, centerY } = selected.geometry;
    gesture.current = { grip, clip: selected.clip, before: selected.picture, startX: event.clientX, startY: event.clientY, middleX: box.left + centerX * unit, middleY: box.top + centerY * unit, unit };
  }

  function move(event: PointerEvent<HTMLElement>) {
    const current = gesture.current;
    if (!current) return;
    const { grip, clip, before, startX, startY, middleX, middleY, unit } = current;
    if (!current.change && Math.hypot(event.clientX - startX, event.clientY - startY) < DRAG_THRESHOLD) return;
    if (grip === 'move') {
      const snap = (value: number, size: number) => (Math.abs(value * size * unit) < SNAP_PIXELS ? 0 : Math.max(-5, Math.min(5, value)));
      const x = snap(before.x + (event.clientX - startX) / unit / canvas.width, canvas.width);
      const y = snap(before.y + (event.clientY - startY) / unit / canvas.height, canvas.height);
      setGuides({ x: x === 0, y: y === 0 });
      current.change = { x, y };
    } else if (grip === 'scale') {
      const ratio = Math.hypot(event.clientX - middleX, event.clientY - middleY) / Math.max(1, Math.hypot(startX - middleX, startY - middleY));
      current.change = { scale: Math.max(MIN_SCALE, Math.min(MAX_SCALE, Math.round(before.scale * ratio * 1000) / 1000)) };
    } else {
      const angleAt = (x: number, y: number) => (Math.atan2(y - middleY, x - middleX) * 180) / Math.PI;
      const angle = normalAngle(before.angle + angleAt(event.clientX, event.clientY) - angleAt(startX, startY));
      const straight = Math.round(angle / 90) * 90;
      current.change = { angle: Math.abs(angle - straight) < SNAP_DEGREES ? normalAngle(straight) : Math.round(angle * 10) / 10 };
    }
    draftPicture(clip, { ...before, ...current.change });
  }

  function end() {
    const current = gesture.current;
    gesture.current = undefined;
    setGuides({ x: false, y: false });
    if (!current?.change) return;
    wasDragged.current = true;
    const { change } = current;
    void placeClip(projectId, current.clip.id, LABELS[current.grip], () => change);
  }

  const percent = (value: number, whole: number) => `${(value / whole) * 100}%`;

  return (
    <div
      ref={area}
      className="absolute inset-0 select-none"
      // Selected text would make the browser drag that instead.
      onDragStart={(event) => event.preventDefault()}
      onClick={(event) => {
        const dragged = wasDragged.current;
        wasDragged.current = false;
        if (dragged || (event.target as HTMLElement).dataset['grip']) return;
        const box = event.currentTarget.getBoundingClientRect();
        const [x, y] = [((event.clientX - box.left) / box.width) * canvas.width, ((event.clientY - box.top) / box.height) * canvas.height];
        const hit = placed.findLast(({ geometry }) => contains(geometry, x, y));
        useEditorStore.getState().selectClip(hit?.clip.id, hit?.clip.trackId);
      }}
    >
      {guides.x && <span className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-visual" />}
      {guides.y && <span className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-visual" />}
      {selected && (
        <div
          data-testid="placement"
          className={cx('absolute touch-none outline-2 outline-video', locked ? 'pointer-events-none outline-dashed' : 'cursor-move')}
          style={{
            left: percent(selected.geometry.centerX - selected.geometry.width / 2, canvas.width),
            top: percent(selected.geometry.centerY - selected.geometry.height / 2, canvas.height),
            width: percent(selected.geometry.width, canvas.width),
            height: percent(selected.geometry.height, canvas.height),
            transform: `rotate(${selected.geometry.rotation}deg)`,
          }}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={cancel}
        >
          {!locked && (
            <>
              {CORNERS.map((corner) => (
                <span
                  key={corner}
                  data-grip="scale"
                  data-testid="resize-handle"
                  className={cx('absolute size-4 touch-none rounded-full border-2 border-video bg-ink before:absolute before:-inset-2', corner)}
                />
              ))}
              <span
                data-grip="rotate"
                data-testid="rotate-handle"
                className={cx(
                  'absolute left-1/2 grid size-7 -translate-x-1/2 cursor-grab touch-none place-items-center rounded-full border-2 border-video bg-ink text-bg',
                  rotateHandlePlace(selected.geometry, canvas),
                )}
              >
                <RotateCw size={14} aria-hidden="true" className="pointer-events-none" />
              </span>
            </>
          )}
        </div>
      )}
    </div>
  );
}
