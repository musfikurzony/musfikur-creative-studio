/**
 * Ways for a picture to replace another one, and to appear and disappear by itself.
 *
 * A transition only says how the two pictures move, fade and are cut off as it goes from 0 to 1.
 * To add one, add an entry here. Nothing else needs to know about it.
 */
export interface Motion {
  opacity: number;
  /** Distance from its own place, as a part of the canvas. */
  x: number;
  y: number;
  scale: number;
  /** Everything outside is cut off. Sides are parts of the size, measured inwards. The circle grows from 0 to 1. */
  reveal: { left: number; top: number; right: number; bottom: number } | { circle: number } | undefined;
}

export const STILL: Motion = { opacity: 1, x: 0, y: 0, scale: 1, reveal: undefined };

interface Transition {
  label: string;
  /** The picture that arrives. Used alone for a picture that appears by itself. */
  to(progress: number): Partial<Motion>;
  /** The picture that leaves. It stays as it is when this is missing. */
  from?(progress: number): Partial<Motion>;
}

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const soft = (progress: number) => progress * progress * (3 - 2 * progress);
const open = { left: 0, top: 0, right: 0, bottom: 0 };

export const TRANSITION_IDS = [
  'dissolve',
  'fade',
  'wipe-left',
  'wipe-right',
  'wipe-up',
  'wipe-down',
  'circle',
  'slide-left',
  'slide-right',
  'slide-up',
  'slide-down',
  'push-left',
  'push-right',
  'push-up',
  'push-down',
  'zoom',
] as const;
export type TransitionId = (typeof TRANSITION_IDS)[number];

/** Names say which way the new picture moves. */
export const TRANSITIONS: Record<TransitionId, Transition> = {
  dissolve: { label: 'Dissolve', to: (p) => ({ opacity: p }) },
  fade: { label: 'Fade out, then in', to: (p) => ({ opacity: clamp(2 * p - 1) }), from: (p) => ({ opacity: clamp(1 - 2 * p) }) },
  'wipe-left': { label: 'Wipe left', to: (p) => ({ reveal: { ...open, left: 1 - p } }) },
  'wipe-right': { label: 'Wipe right', to: (p) => ({ reveal: { ...open, right: 1 - p } }) },
  'wipe-up': { label: 'Wipe up', to: (p) => ({ reveal: { ...open, top: 1 - p } }) },
  'wipe-down': { label: 'Wipe down', to: (p) => ({ reveal: { ...open, bottom: 1 - p } }) },
  circle: { label: 'Circle', to: (p) => ({ reveal: { circle: p } }) },
  'slide-left': { label: 'Slide left', to: (p) => ({ x: 1 - soft(p) }) },
  'slide-right': { label: 'Slide right', to: (p) => ({ x: soft(p) - 1 }) },
  'slide-up': { label: 'Slide up', to: (p) => ({ y: 1 - soft(p) }) },
  'slide-down': { label: 'Slide down', to: (p) => ({ y: soft(p) - 1 }) },
  'push-left': { label: 'Push left', to: (p) => ({ x: 1 - soft(p) }), from: (p) => ({ x: -soft(p) }) },
  'push-right': { label: 'Push right', to: (p) => ({ x: soft(p) - 1 }), from: (p) => ({ x: soft(p) }) },
  'push-up': { label: 'Push up', to: (p) => ({ y: 1 - soft(p) }), from: (p) => ({ y: -soft(p) }) },
  'push-down': { label: 'Push down', to: (p) => ({ y: soft(p) - 1 }), from: (p) => ({ y: soft(p) }) },
  zoom: { label: 'Zoom', to: (p) => ({ opacity: p, scale: 0.5 + 0.5 * soft(p) }), from: (p) => ({ scale: 1 + soft(p) }) },
};

export const ENTRANCE_IDS = [
  'none',
  'dissolve',
  'slide-left',
  'slide-right',
  'slide-up',
  'slide-down',
  'wipe-left',
  'wipe-right',
  'wipe-up',
  'wipe-down',
  'circle',
  'zoom',
  'typewriter',
] as const;
export type EntranceId = (typeof ENTRANCE_IDS)[number];

export const entranceLabel = (id: EntranceId): string =>
  id === 'none' ? 'None' : id === 'typewriter' ? 'Letter by letter' : id === 'dissolve' ? 'Fade' : TRANSITIONS[id].label;

const complete = (motion: Partial<Motion> | undefined): Motion => ({ ...STILL, ...motion });

export const transitionMotion = (id: TransitionId, progress: number, side: 'from' | 'to'): Motion => complete(TRANSITIONS[id][side]?.(clamp(progress)));

/** `shown` goes from 0 to 1 while a picture appears, and back while it disappears. */
export function entranceMotion(id: EntranceId, shown: number, leaving: boolean): Motion {
  if (id === 'none' || id === 'typewriter') return STILL;
  const motion = complete(TRANSITIONS[id].to(clamp(shown)));
  // Leaving to the left means going on to the left, not back to where it came from.
  return leaving ? { ...motion, x: -motion.x, y: -motion.y } : motion;
}
