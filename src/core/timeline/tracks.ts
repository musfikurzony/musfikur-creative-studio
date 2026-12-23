import { EditError } from '../project/EditError';
import { createId } from '../project/createProject';
import type { Project } from '../project/schema';
import type { EditResult } from './edit';
import type { Track } from './timeline';

const MAX_TRACKS = 32;
const MAX_TRACK_NAME = 40;

export type TrackKind = Track['kind'];
const NAMES: Record<TrackKind, string> = { audio: 'Audio', video: 'Video', text: 'Text' };

export const tracksOf = (project: Pick<Project, 'tracks'>, kind: TrackKind): Track[] => project.tracks.filter((track) => track.kind === kind);

/** In the order they are shown: text, then pictures, then sound. What is higher is in front. */
export const shownTracks = (project: Pick<Project, 'tracks'>): Track[] => [...tracksOf(project, 'text'), ...tracksOf(project, 'video'), ...tracksOf(project, 'audio')];

/** The chosen track, or the first one when the choice is gone or of another kind. */
export const findTrack = (project: Pick<Project, 'tracks'>, trackId?: string, kind?: TrackKind): Track | undefined => {
  const tracks = kind ? tracksOf(project, kind) : shownTracks(project);
  return tracks.find((track) => track.id === trackId) ?? tracks[0];
};

/** A new text or picture track goes in front of the others of its kind unless `behind` is given, a new audio track below them. */
export function addTrack(project: Project, kind: TrackKind = 'audio', behind = false): { project: Project; track: Track } {
  const tracks = tracksOf(project, kind);
  const label = NAMES[kind];
  if (tracks.length >= MAX_TRACKS) throw new EditError(`A project can have up to ${MAX_TRACKS} ${label.toLowerCase()} tracks.`);
  const names = new Set(tracks.map((track) => track.name));
  let number = tracks.length + 1;
  while (names.has(`${label} ${number}`)) number += 1;
  const track: Track = { id: createId(), kind, name: `${label} ${number}`, muted: false, solo: false, locked: false, hidden: false, volume: 0, pan: 0 };
  return { project: { ...project, tracks: kind === 'audio' || behind ? [...project.tracks, track] : [track, ...project.tracks] }, track };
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

/** Moves a track so that it ends up at `index` among the tracks of its kind. */
export function moveTrack(project: Project, trackId: string, index: number): EditResult {
  const track = project.tracks.find((t) => t.id === trackId);
  if (!track) return { project };
  const tracks = tracksOf(project, track.kind);
  const order = tracks.filter((t) => t !== track);
  order.splice(Math.max(0, Math.min(order.length, index)), 0, track);
  let next = 0;
  // Other kinds of tracks keep their places.
  return { project: { ...project, tracks: project.tracks.map((t) => (t.kind === track.kind ? (order[next++] as Track) : t)) } };
}
