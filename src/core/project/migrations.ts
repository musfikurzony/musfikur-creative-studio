import { PLAIN_LOOK } from '../color/look';
import { PLAIN_PICTURE } from '../timeline/placement';
import { DEFAULT_AUDIO_EXPORT } from '../audio/exportFormats';
import { CURRENT_SCHEMA_VERSION, projectSchema, type Project } from './schema';

type RawProject = Record<string, unknown>;
type Migration = (project: RawProject) => RawProject;

/**
 * migrations[n] turns a version n project into version n + 1.
 * Steps are permanent: never edit one that has shipped, add the next one.
 */
const migrations: Record<number, Migration> = {
  // Clips can fade and play backwards.
  1: (project) => {
    const { clips } = project;
    if (!Array.isArray(clips)) return project;
    return { ...project, clips: clips.map((clip: object) => ({ fadeIn: 0, fadeOut: 0, reversed: false, ...clip })) };
  },
  // Tracks have a volume and a position between left and right.
  2: (project) => {
    const { tracks } = project;
    if (!Array.isArray(tracks)) return project;
    return { ...project, tracks: tracks.map((track: object) => ({ volume: 0, pan: 0, ...track })) };
  },
  // Clips have their own level, speed and pitch.
  3: (project) => {
    const { clips } = project;
    if (!Array.isArray(clips)) return project;
    return { ...project, clips: clips.map((clip: object) => ({ gain: 0, speed: 1, keepPitch: true, pitch: 0, ...clip })) };
  },
  // Phase 7 remembers how sound was exported.
  4: (project) => {
    const settings = project['exportSettings'];
    if (typeof settings !== 'object' || settings === null) return project;
    return { ...project, exportSettings: { audio: DEFAULT_AUDIO_EXPORT, ...settings } };
  },
  // Phase 8 puts video and images on the timeline.
  5: (project) => {
    const { clips, tracks } = project;
    if (!Array.isArray(clips) || !Array.isArray(tracks)) return project;
    return {
      ...project,
      tracks: tracks.map((track: object) => ({ hidden: false, ...track })),
      clips: clips.map((clip: object) => ({ still: false, muted: false, ...clip })),
    };
  },
  // Phase 9 places pictures on the canvas.
  6: (project) => {
    const { clips } = project;
    if (!Array.isArray(clips)) return project;
    return { ...project, clips: clips.map((clip: object) => ({ picture: PLAIN_PICTURE, ...clip })) };
  },
  // Phase 10 adds text, colors, movement and transitions, which belong to the clips.
  7: (project) => {
    const { clips } = project;
    if (!Array.isArray(clips)) return project;
    const entrance = { type: 'none', duration: 500_000 };
    const added = { look: PLAIN_LOOK, text: null, keys: [], transition: 'dissolve', enter: entrance, leave: entrance };
    return { ...project, luts: [], clips: clips.map((clip: object) => ({ ...added, ...clip })) };
  },
  // Phase 12 adds the music visualizer.
  8: (project) => {
    const { clips } = project;
    return Array.isArray(clips) ? { ...project, clips: clips.map((clip: object) => ({ visual: null, ...clip })) } : project;
  },
  // Phase 13 exports videos.
  9: (project) => {
    const settings = project['exportSettings'];
    return typeof settings === 'object' && settings !== null ? { ...project, exportSettings: { quality: 'standard', ...settings } } : project;
  },
};

export type UnreadableReason = 'damaged' | 'too-new';

export class UnreadableProjectError extends Error {
  readonly reason: UnreadableReason;

  constructor(reason: UnreadableReason, options?: ErrorOptions) {
    super(
      reason === 'too-new'
        ? 'This project was saved by a newer version of the app. Reload the page to update.'
        : 'This project’s saved data is damaged and can’t be read.',
      options,
    );
    this.name = 'UnreadableProjectError';
    this.reason = reason;
  }
}

/** Applies each step in turn, stamping the version so a step cannot forget to. */
export function runMigrations(raw: RawProject, steps: Record<number, Migration>, target: number): RawProject {
  let project = raw;
  let version = project['schemaVersion'];
  if (typeof version !== 'number' || !Number.isInteger(version)) throw new UnreadableProjectError('damaged');
  if (version > target) throw new UnreadableProjectError('too-new');
  while (version < target) {
    const step = steps[version];
    if (!step) throw new UnreadableProjectError('damaged');
    version += 1;
    project = { ...step(project), schemaVersion: version };
  }
  return project;
}

/** The only way stored or imported data becomes a Project. */
export function parseProject(raw: unknown): Project {
  if (typeof raw !== 'object' || raw === null) throw new UnreadableProjectError('damaged');
  const migrated = runMigrations(raw as RawProject, migrations, CURRENT_SCHEMA_VERSION);
  const result = projectSchema.safeParse(migrated);
  if (!result.success) throw new UnreadableProjectError('damaged', { cause: result.error });
  return result.data;
}
