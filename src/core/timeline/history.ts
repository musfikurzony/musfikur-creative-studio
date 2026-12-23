import { EditError } from '../project/EditError';
import type { Project } from '../project/schema';

/** The part of a project that undo restores. The name, settings and media list are not edits to the timeline. */
const TIMELINE_KEYS = ['tracks', 'clips', 'effects', 'transitions', 'keyframes', 'markers'] as const;
type Timeline = Pick<Project, (typeof TIMELINE_KEYS)[number]>;

interface Entry {
  label: string;
  before: Timeline;
  after: Timeline;
  /** Descriptions of every file either state uses, in case one has left the project since. */
  assets: Project['assets'];
}

export interface History {
  past: readonly Entry[];
  future: readonly Entry[];
}

export const EMPTY_HISTORY: History = { past: [], future: [] };
const MAX_ENTRIES = 200;

/** Thrown when the timeline is not in the state the history expects, for example after an edit in another tab. */
export class HistoryMismatchError extends EditError {
  constructor() {
    super('The timeline was changed in another tab, so earlier steps can’t be undone here.');
    this.name = 'HistoryMismatchError';
  }
}

const timelineOf = (project: Project): Timeline =>
  Object.fromEntries(TIMELINE_KEYS.map((key) => [key, project[key]])) as Timeline;

const isSame = (a: Timeline, b: Timeline) => JSON.stringify(timelineOf(a as Project)) === JSON.stringify(timelineOf(b as Project));

/** Adds a finished edit. An edit that changed nothing is not worth a step. */
export function record(history: History, label: string, before: Project, after: Project): History {
  if (isSame(before, after)) return history;
  const assets = new Map([...before.assets, ...after.assets].map((asset) => [asset.id, asset]));
  const entry = { label, before: timelineOf(before), after: timelineOf(after), assets: [...assets.values()] };
  return { past: [...history.past, entry].slice(-MAX_ENTRIES), future: [] };
}

/** The entry a step would use, a function that applies it, and the history afterwards. */
export function planStep(history: History, direction: 'undo' | 'redo') {
  const isUndo = direction === 'undo';
  const entry = isUndo ? history.past.at(-1) : history.future[0];
  if (!entry) return undefined;
  return {
    label: entry.label,
    history: isUndo
      ? { past: history.past.slice(0, -1), future: [entry, ...history.future] }
      : { past: [...history.past, entry], future: history.future.slice(1) },
    apply(project: Project): Project {
      if (!isSame(project, isUndo ? entry.after : entry.before)) throw new HistoryMismatchError();
      const target = isUndo ? entry.before : entry.after;
      const present = new Set(project.assets.map((asset) => asset.id));
      const used = new Set(target.clips.map((clip) => clip.assetId));
      return {
        ...project,
        ...target,
        assets: [...project.assets, ...entry.assets.filter((asset) => used.has(asset.id) && !present.has(asset.id))],
      };
    },
  };
}
