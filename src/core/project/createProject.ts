import { DEFAULT_AUDIO_EXPORT } from '../audio/exportFormats';
import { CURRENT_SCHEMA_VERSION, MAX_NAME_LENGTH, projectSchema, type Project, type ProjectSettings } from './schema';

/** crypto.randomUUID is missing on plain-http pages, such as a phone testing the dev server over Wi-Fi. */
export function createId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function createProject(name: string, settings: ProjectSettings, now = Date.now()): Project {
  return projectSchema.parse({
    schemaVersion: CURRENT_SCHEMA_VERSION,
    id: createId(),
    name,
    revision: 0,
    createdAt: now,
    updatedAt: now,
    settings,
    tracks: [],
    assets: [],
    clips: [],
    effects: [],
    transitions: [],
    keyframes: [],
    markers: [],
    exportSettings: { container: 'mp4', resolution: null, audio: DEFAULT_AUDIO_EXPORT },
  } satisfies Project);
}

export function duplicateProject(source: Project, name: string, now = Date.now()): Project {
  return { ...structuredClone(source), id: createId(), name, revision: 0, createdAt: now, updatedAt: now };
}

/** "Demo" → "Demo 2" → "Demo 3", staying within the name length limit. */
export function uniqueName(base: string, taken: Iterable<string>): string {
  const names = new Set(Array.from(taken, (name) => name.toLowerCase()));
  if (!names.has(base.toLowerCase())) return base;
  for (let n = 2; ; n++) {
    const suffix = ` ${n}`;
    const candidate = base.slice(0, MAX_NAME_LENGTH - suffix.length).trimEnd() + suffix;
    if (!names.has(candidate.toLowerCase())) return candidate;
  }
}
