import type { Project } from '@/core/project/schema';
import { audibleClips } from '@/core/timeline/edit';
import type { Clip } from '@/core/timeline/timeline';

const cache = new WeakMap<Project['clips'], Clip[]>();

/** The project's clips as they sound. The same project always gives the same array, so playback isn't restarted needlessly. */
export function audibleClipsOf(project: Pick<Project, 'clips' | 'tracks'>): Clip[] {
  let clips = cache.get(project.clips);
  if (!clips) cache.set(project.clips, (clips = audibleClips(project)));
  return clips;
}
