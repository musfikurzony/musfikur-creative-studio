import { Diamond } from 'lucide-react';
import { cx } from '@/components/ui/cx';
import { Tip } from '@/components/ui/Tip';
import type { Project } from '@/core/project/schema';
import { toggleKey } from '@/core/timeline/edit';
import { keyAt, keysOf, type KeyProperty } from '@/core/timeline/keys';
import { clipEnd, type Clip } from '@/core/timeline/timeline';
import { applyEdit } from '@/features/timeline/editCommands';
import { usePlaybackStore } from '@/stores/playbackStore';

interface Props {
  project: Project;
  clip: Clip;
  property: KeyProperty;
  /** What the property is called next to its slider. */
  name: string;
  playhead: number;
}

/** Sets or removes a keyframe at the playhead. */
export function KeyframeButton({ project, clip, property, name, playhead }: Props) {
  const inside = playhead >= clip.start && playhead < clipEnd(clip);
  const here = inside && keyAt(clip.keys, property, playhead - clip.start) !== undefined;
  const animated = keysOf(clip.keys, property).length > 0;
  return (
    <Tip label={!inside ? 'Move the playhead onto the clip first' : here ? 'Remove this keyframe' : 'Set a keyframe here'}>
      <button
        type="button"
        aria-label={`Keyframe for ${name.toLowerCase()}`}
        aria-pressed={here}
        aria-disabled={!inside}
        className={cx('-my-1 grid size-6 place-items-center rounded-sm hover:bg-raised pointer-coarse:size-9', animated ? 'text-video' : 'text-muted', !inside && 'opacity-40')}
        onClick={() => inside && void applyEdit(project.id, here ? 'Remove keyframe' : 'Set keyframe', (p) => toggleKey(p, clip.id, property, usePlaybackStore.getState().getPosition()))}
      >
        <Diamond size={12} fill={here ? 'currentColor' : 'none'} aria-hidden="true" />
      </button>
    </Tip>
  );
}
