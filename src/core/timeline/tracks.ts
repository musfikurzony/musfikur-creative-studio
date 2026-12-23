import { EditError } from '../project/EditError';
import { createId } from '../project/createProject';
import type { Project } from '../project/schema';
import type { EditResult } from './edit';
import type { Track } from './timeline';

const MAX_TRACKS = 32;
const MAX_TRACK_NAME = 40;

export const audioTracks = (project: Pick<Project, 'tracks'>): Track[] => project.tracks.filter((track) => track.kind === 'audio');

/** The chosen audio track, or the first one when the choice is gone. */
export const findAudioTrack = (project: Pick<Project, 'tracks'>, trackId?: string): Track | undefined => {
  const tracks = audioTracks(project);
  return tracks.find((track) => track.id === trackId) ?? tracks[0];
};

export function addTrack(project: Project): { project: Project; track: Track } {
  const tracks = audioTracks(project);
  if (tracks.length >= MAX_TRACKS) throw new EditError(`A project can have up to ${MAX_TRACKS} audio tracks.`);
  const names = new Set(tracks.map((track) => track.name));
  let number = tracks.length + 1;
  while (names.has(`Audio ${number}`)) number += 1;
  const track: Track = { id: createId(), kind: 'audio', name: `Audio ${number}`, muted: false, solo: false, locked: false, volume: 0, pan: 0 };
  return { project: { ...project, tracks: [...project.tracks, track] }, track };
}

export function updateTrack(project: Project, trackId: string, change: Partial<Omit<Track, 'id' | 'kind'>>): EditResult {
  const { name } = change;
  const next = name === undefined ? change : { ...change, name: name.replace(/\s+/g, ' ').trim().slice(0, MAX_TRACK_NAME) };
  if (next.name === '') throw new EditError('Give the track a name.');
  return { project: { ...project, tracks: project.tracks.map((track) => (track.id === trackId ? { ...track, ...next } : track)) } };
}

export function removeTrack(project: Project, trackId: string): EditResult {
  const track = project.tracks.find((t) => t.id === trackId);
  if (track?.locked) throw new EditError(`“${track.name}” is locked. Unlock it first.`);
  return {
    project: {
      ...project,
      tracks: project.tracks.filter((t) => t.id !== trackId),
      clips: project.clips.filter((clip) => clip.trackId !== trackId),
      effects: project.effects.filter((effect) => effect.targetId !== trackId),
    },
  };
}

/** Moves a track so that it ends up at `index` among the audio tracks. */
export function moveTrack(project: Project, trackId: string, index: number): EditResult {
  const tracks = audioTracks(project);
  const track = tracks.find((t) => t.id === trackId);
  if (!track) return { project };
  const order = tracks.filter((t) => t !== track);
  order.splice(Math.max(0, Math.min(order.length, index)), 0, track);
  let next = 0;
  // Other kinds of tracks keep their places.
  return { project: { ...project, tracks: project.tracks.map((t) => (t.kind === 'audio' ? (order[next++] as Track) : t)) } };
}
