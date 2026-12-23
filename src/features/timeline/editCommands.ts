import {
  Blend,
  ClipboardPaste,
  Combine,
  Copy,
  CopyPlus,
  Crop,
  Rewind,
  Scissors,
  Snowflake,
  SquareSplitHorizontal,
  Trash2,
  TrendingDown,
  TrendingUp,
  VolumeOff,
  type LucideIcon,
} from 'lucide-react';
import type { Project } from '@/core/project/schema';
import * as edit from '@/core/timeline/edit';
import type { EditResult, EditTarget } from '@/core/timeline/edit';
import type { Clip } from '@/core/timeline/timeline';
import { findTrack } from '@/core/timeline/tracks';
import type { Micros } from '@/core/time/micros';
import { errorMessage } from '@/stores/errorMessage';
import { useEditorStore } from '@/stores/editorStore';
import { notify } from '@/stores/notificationStore';
import { usePlaybackStore } from '@/stores/playbackStore';
import { useProjectStore } from '@/stores/projectStore';
import { audibleClipsOf } from './audible';

export type CommandId =
  | 'split' | 'cut' | 'copy' | 'paste' | 'duplicate' | 'delete'
  | 'join' | 'freeze' | 'trim' | 'reverse' | 'silence' | 'fade-in' | 'fade-out' | 'crossfade';

export interface EditCommand {
  id: CommandId;
  label: string;
  hint: string;
  shortcut?: string;
  icon: LucideIcon;
}

export const EDIT_COMMANDS: Record<CommandId, EditCommand> = {
  split: { id: 'split', label: 'Split', hint: 'Split at the playhead', shortcut: 'S', icon: SquareSplitHorizontal },
  cut: { id: 'cut', label: 'Cut', hint: 'Cut', shortcut: 'Ctrl+X', icon: Scissors },
  copy: { id: 'copy', label: 'Copy', hint: 'Copy', shortcut: 'Ctrl+C', icon: Copy },
  paste: { id: 'paste', label: 'Paste', hint: 'Paste at the playhead', shortcut: 'Ctrl+V', icon: ClipboardPaste },
  duplicate: { id: 'duplicate', label: 'Duplicate', hint: 'Put a copy right after it', shortcut: 'Ctrl+D', icon: CopyPlus },
  delete: { id: 'delete', label: 'Delete', hint: 'Delete and close the gap', shortcut: 'Delete', icon: Trash2 },
  join: { id: 'join', label: 'Join', hint: 'Join pieces that were split', icon: Combine },
  freeze: { id: 'freeze', label: 'Freeze', hint: 'Hold the picture under the playhead for a while', icon: Snowflake },
  trim: { id: 'trim', label: 'Keep selection', hint: 'Remove the rest of the clip around the selection', icon: Crop },
  reverse: { id: 'reverse', label: 'Reverse', hint: 'Play it backwards', icon: Rewind },
  silence: { id: 'silence', label: 'Silence', hint: 'Remove it but keep its time empty', icon: VolumeOff },
  'fade-in': { id: 'fade-in', label: 'Fade in', hint: 'Start silent and get louder', icon: TrendingUp },
  'fade-out': { id: 'fade-out', label: 'Fade out', hint: 'Get quieter until silent', icon: TrendingDown },
  crossfade: { id: 'crossfade', label: 'Crossfade', hint: 'Blend two neighbouring clips', icon: Blend },
};

const isOnVideoTrack = (project: Project, clip: Clip) => project.tracks.some((track) => track.kind === 'video' && track.id === clip.trackId);

/** The selected stretch of time or clip. Selections that no longer exist count as none. */
export function targetIn(project: Project, { clipId, range, trackId } = useEditorStore.getState()): EditTarget | undefined {
  if (range) {
    const track = findTrack(project, trackId);
    return track && { trackId: track.id, range };
  }
  return clipId !== undefined && project.clips.some((clip) => clip.id === clipId) ? { clipId } : undefined;
}

export function isAvailable(id: CommandId, project: Project, target: EditTarget | undefined, hasClipboard: boolean): boolean {
  if (id === 'paste') return hasClipboard;
  if (project.clips.length === 0) return false;
  if (id === 'split') return true;
  if (id === 'freeze') return project.clips.some((clip) => isOnVideoTrack(project, clip));
  if (id === 'trim') return target !== undefined && 'range' in target;
  return target !== undefined;
}

/** Saves an edit, then updates the selection and playhead. Refusals and failures are shown to the user. */
export async function applyEdit(projectId: string, label: string, recipe: (project: Project) => EditResult): Promise<boolean> {
  let result: EditResult | undefined;
  try {
    await useProjectStore.getState().edit(projectId, label, (project) => (result = recipe(project)).project);
  } catch (error) {
    notify({ tone: 'error', title: `${label} didn’t work`, detail: errorMessage(error) });
    return false;
  }
  const { current } = useProjectStore.getState();
  if (!result || current.status !== 'ready' || current.id !== projectId) return false;
  if (result.selectClip) {
    const clip = current.project.clips.find((c) => c.id === result?.selectClip);
    useEditorStore.getState().selectClip(result.selectClip, clip?.trackId);
  }
  if (result.playhead !== undefined) {
    // The engine must know the new length first, or it would stop at the old end.
    usePlaybackStore.getState().setClips(audibleClipsOf(current.project));
    usePlaybackStore.getState().seek(result.playhead);
  }
  return true;
}

export async function runCommand(id: CommandId, project: Project): Promise<void> {
  const editor = useEditorStore.getState();
  const target = targetIn(project);
  if (!isAvailable(id, project, target, editor.clipboard !== undefined)) return;
  const playhead: Micros = usePlaybackStore.getState().getPosition();
  const { label } = EDIT_COMMANDS[id];
  const apply = (recipe: (current: Project) => EditResult) => applyEdit(project.id, label, recipe);

  if (id === 'split') return void (await apply((p) => edit.split(p, target, playhead, editor.trackId)));
  if (id === 'freeze') {
    const clip = target && 'clipId' in target ? project.clips.find((c) => c.id === target.clipId) : undefined;
    const clipId = clip && isOnVideoTrack(project, clip) ? clip.id : undefined;
    return void (await apply((p) => edit.freezeFrame(p, playhead, clipId, editor.trackId)));
  }
  if (id === 'paste') {
    const { clipboard, range } = editor;
    if (clipboard && (await apply((p) => edit.paste(p, clipboard, playhead, range, editor.trackId)))) clearRange();
    return;
  }
  if (!target) return;
  if (id === 'copy' || id === 'cut') {
    try {
      editor.setClipboard(edit.copy(project, target));
    } catch (error) {
      notify({ tone: 'error', title: `${label} didn’t work`, detail: errorMessage(error) });
      return;
    }
    if (id === 'copy') return;
  }
  const recipes: Record<Exclude<CommandId, 'split' | 'paste' | 'copy' | 'freeze'>, (p: Project) => EditResult> = {
    cut: (p) => edit.remove(p, target),
    delete: (p) => edit.remove(p, target),
    duplicate: (p) => edit.duplicate(p, target),
    join: (p) => edit.join(p, target),
    trim: (p) => ('range' in target ? edit.trimToRange(p, target) : { project: p }),
    reverse: (p) => edit.reverse(p, target),
    silence: (p) => edit.silence(p, target),
    'fade-in': (p) => edit.fade(p, target, 'fadeIn'),
    'fade-out': (p) => edit.fade(p, target, 'fadeOut'),
    crossfade: (p) => edit.crossfade(p, target),
  };
  const done = await apply(recipes[id]);
  // The selected time now holds something else.
  if (done && ['cut', 'delete', 'duplicate', 'trim'].includes(id)) clearRange();
}

/** Leaves a selected clip alone, such as one that was just pasted. */
function clearRange() {
  const { range, selectRange } = useEditorStore.getState();
  if (range) selectRange(undefined);
}

export async function stepHistory(direction: 'undo' | 'redo'): Promise<void> {
  try {
    await useProjectStore.getState().step(direction);
  } catch (error) {
    notify({ tone: 'error', title: direction === 'undo' ? 'Undo didn’t work' : 'Redo didn’t work', detail: errorMessage(error) });
  }
}
