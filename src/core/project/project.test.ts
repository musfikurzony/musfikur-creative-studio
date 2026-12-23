import { DEFAULT_AUDIO_EXPORT } from '@/core/audio/exportFormats';
import { describe, expect, it } from 'vitest';
import { createProject, duplicateProject, uniqueName } from './createProject';
import { PLAIN_LOOK } from '../color/look';
import { PLAIN_PICTURE } from '../timeline/placement';
import { parseProject, runMigrations, UnreadableProjectError } from './migrations';
import { defaultSettings } from './presets';
import { MAX_NAME_LENGTH, projectSettingsSchema } from './schema';

const project = () => createProject('Demo', defaultSettings(), 1000);

describe('createProject', () => {
  it('creates a project that the parser accepts unchanged', () => {
    const created = project();
    expect(parseProject(JSON.parse(JSON.stringify(created)))).toEqual(created);
  });

  it('tidies the name and rejects an empty one', () => {
    expect(createProject('  My   film ', defaultSettings()).name).toBe('My film');
    expect(() => createProject('   ', defaultSettings())).toThrow();
  });

  it('keeps names in any language intact', () => {
    expect(createProject('Été à 東京', defaultSettings()).name).toBe('Été à 東京');
  });
});

describe('settings', () => {
  it.each([[1919, 1080], [0, 1080], [1920, 10_000], [1920.5, 1080]])('rejects a %d × %d canvas', (width, height) => {
    expect(projectSettingsSchema.safeParse({ ...defaultSettings(), canvas: { width, height } }).success).toBe(false);
  });
});

describe('duplicateProject', () => {
  it('is independent of the original', () => {
    const original = project();
    const copy = duplicateProject(original, 'Demo 2', 2000);
    copy.settings.canvas.width = 640;
    expect(copy.id).not.toBe(original.id);
    expect(original.settings.canvas.width).toBe(1920);
  });
});

describe('uniqueName', () => {
  it('numbers clashing names, ignoring case', () => {
    expect(uniqueName('Demo', [])).toBe('Demo');
    expect(uniqueName('Demo', ['demo', 'Demo 2'])).toBe('Demo 3');
  });

  it('stays within the length limit', () => {
    const long = 'x'.repeat(MAX_NAME_LENGTH);
    expect(uniqueName(long, [long])).toHaveLength(MAX_NAME_LENGTH);
  });
});

describe('migrations', () => {
  it('runs each step in order and stamps the version', () => {
    const steps = {
      1: (raw: Record<string, unknown>) => ({ ...raw, log: ['1→2'] }),
      2: (raw: Record<string, unknown>) => ({ ...raw, log: [...(raw['log'] as string[]), '2→3'] }),
    };
    expect(runMigrations({ schemaVersion: 1 }, steps, 3)).toEqual({ schemaVersion: 3, log: ['1→2', '2→3'] });
  });

  it('refuses projects from a newer app instead of guessing', () => {
    expect(() => parseProject({ ...project(), schemaVersion: 99 })).toThrow(
      expect.objectContaining({ reason: 'too-new' }),
    );
  });

  it('opens version 1 projects, whose clips had no fades', () => {
    const clip = { id: 'c', trackId: 't', assetId: 'a', start: 5, duration: 10, sourceStart: 0 };
    const opened = parseProject({ ...project(), schemaVersion: 1, clips: [clip] });
    expect(opened.clips).toEqual([{ ...clip, fadeIn: 0, fadeOut: 0, reversed: false, gain: 0, speed: 1, keepPitch: true, pitch: 0, still: false, muted: false, picture: PLAIN_PICTURE, look: PLAIN_LOOK, text: null, visual: null, keys: [], transition: 'dissolve', enter: { type: 'none', duration: 500_000 }, leave: { type: 'none', duration: 500_000 } }]);
  });

  it('opens version 2 projects, whose tracks had no volume', () => {
    const track = { id: 't', kind: 'audio', name: 'Audio 1', muted: true, solo: false, locked: false };
    expect(parseProject({ ...project(), schemaVersion: 2, tracks: [track] }).tracks).toEqual([{ ...track, volume: 0, pan: 0, hidden: false }]);
  });

  it('opens version 4 projects, which had no audio export settings', () => {
    const video = { container: 'webm', resolution: null };
    const opened = parseProject({ ...project(), schemaVersion: 4, exportSettings: video });
    expect(opened.exportSettings).toEqual({ ...video, quality: 'standard', audio: DEFAULT_AUDIO_EXPORT });
  });

  it.each([null, 'text', {}, { schemaVersion: 1 }, { schemaVersion: 0 }])('reports damaged data: %j', (raw) => {
    expect(() => parseProject(raw)).toThrow(UnreadableProjectError);
  });
});
