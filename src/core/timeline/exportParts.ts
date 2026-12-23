import type { Project } from '@/core/project/schema';
import { MASTER } from './effects';
import { mixTracks } from './mix';
import { hasSound } from './timeline';
import { shownTracks } from './tracks';

/** The whole mix, every track as its own file, or the ID of one track. */
export type ExportScope = 'mix' | 'tracks' | { trackId: string };

export interface ExportPart {
  /** Undefined for the whole mix. */
  trackName: string | undefined;
  source: Pick<Project, 'tracks' | 'clips' | 'effects'>;
}

/**
 * Tracks are exported with their own volume, pan and effects, but without the effects of the whole mix. Being muted
 * or not solo does not matter, because asking for a track by itself is clear enough.
 */
export function exportParts(project: Project, scope: ExportScope): ExportPart[] {
  if (scope === 'mix') {
    const mix = mixTracks(project.tracks);
    const heard = project.clips.some((clip) => hasSound(clip) && (mix.get(clip.trackId)?.gain ?? 0) > 0);
    if (!heard) throw new Error('Nothing would be heard. Add a sound, or check which tracks are muted.');
    return [{ trackName: undefined, source: { tracks: project.tracks, clips: project.clips, effects: project.effects } }];
  }
  const parts = shownTracks(project)
    .filter((track) => scope === 'tracks' || track.id === scope.trackId)
    .map((track) => ({
      trackName: track.name,
      source: {
        tracks: [{ ...track, muted: false, solo: false }],
        clips: project.clips.filter((clip) => clip.trackId === track.id && hasSound(clip)),
        effects: project.effects.filter((effect) => effect.targetId === track.id && effect.targetId !== MASTER),
      },
    }))
    .filter((part) => part.source.clips.length > 0);
  if (parts.length === 0) throw new Error('There is no sound on this track.');
  return parts;
}
