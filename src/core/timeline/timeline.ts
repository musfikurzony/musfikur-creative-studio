import { createId } from '../project/createProject';
import type { Project } from '../project/schema';
import { micros, type Micros } from '../time/micros';

export type Clip = Project['clips'][number];
export type Track = Project['tracks'][number];

export const clipEnd = (clip: Clip): Micros => micros(clip.start + clip.duration);

export const timelineDuration = (project: Project): Micros =>
  micros(project.clips.reduce((end, clip) => Math.max(end, clipEnd(clip)), 0));

/** Adds a sound after everything else on the audio track, creating the track the first time. */
export function appendAudioClip(project: Project, assetId: string): Project {
  const asset = project.assets.find((a) => a.id === assetId);
  if (!asset || asset.kind !== 'audio') throw new Error('Only audio files in this project can be added here.');
  if (!asset.duration) throw new Error('This file has no sound in it.');

  const existing = project.tracks.find((track) => track.kind === 'audio');
  const track: Track = existing ?? { id: createId(), kind: 'audio', name: 'Audio 1', muted: false, solo: false, locked: false };
  const start = project.clips.reduce((end, clip) => (clip.trackId === track.id ? Math.max(end, clipEnd(clip)) : end), 0);
  const clip: Clip = {
    id: createId(),
    trackId: track.id,
    assetId,
    start: micros(start),
    duration: asset.duration,
    sourceStart: micros(0),
  };
  return {
    ...project,
    tracks: existing ? project.tracks : [...project.tracks, track],
    clips: [...project.clips, clip],
  };
}

export const removeClip = (project: Project, clipId: string): Project => ({
  ...project,
  clips: project.clips.filter((clip) => clip.id !== clipId),
});
