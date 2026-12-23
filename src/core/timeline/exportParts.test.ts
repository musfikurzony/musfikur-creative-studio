import { expect, it } from 'vitest';
import { DEFAULT_AUDIO_EXPORT, estimateSize, exportFormat, exportSampleRate, EXPORT_FORMATS, qualityFor } from '../audio/exportFormats';
import { createProject } from '../project/createProject';
import type { Project } from '../project/schema';
import { defaultSettings } from '../project/presets';
import { addEffect, MASTER } from './effects';
import { exportParts } from './exportParts';
import { addTrack } from './tracks';
import { appendAudioClip } from './edit';

function twoTracks(): Project {
  let project: Project = createProject('Demo', defaultSettings());
  project = addTrack(addTrack(project).project).project;
  project = addTrack(project).project;
  const sound = { id: 'a', kind: 'audio', name: 'a.wav', duration: 1e6, hasAudio: true };
  project = { ...project, assets: [sound as unknown as Project['assets'][number]] };
  const [first, second] = project.tracks;
  project = appendAudioClip(project, 'a', first?.id ?? '').project;
  project = appendAudioClip(project, 'a', second?.id ?? '').project;
  project = addEffect(project, MASTER, 'limiter').project;
  return addEffect(project, second?.id ?? '', 'echo').project;
}

it('exports the whole mix, one track or every track with sound', () => {
  const project = twoTracks();
  const [first, second, empty] = project.tracks;
  expect(exportParts(project, 'mix')[0]?.source.effects).toHaveLength(2);
  expect(exportParts(project, 'tracks').map((part) => part.trackName)).toEqual([first?.name, second?.name]);
  const muted = { ...project, tracks: project.tracks.map((track) => ({ ...track, muted: true })) };
  const [part] = exportParts(muted, { trackId: second?.id ?? '' });
  expect(part?.source.tracks).toMatchObject([{ id: second?.id ?? '', muted: false }]);
  expect(part?.source.effects.map((effect) => effect.type)).toEqual(['echo']);
  expect(() => exportParts(muted, 'mix')).toThrow('muted');
  expect(() => exportParts(project, { trackId: empty?.id ?? '' })).toThrow('no sound');
});

it('only offers settings a format has', () => {
  for (const format of EXPORT_FORMATS) expect(qualityFor(format, format.initial)).toBe(format.initial);
  expect(qualityFor(exportFormat('mp3'), 24)).toBe(256);
  expect(exportSampleRate(exportFormat('mp3'), 96_000)).toBe(48_000);
  expect(exportSampleRate(exportFormat('mp3'), 44_100)).toBe(44_100);
  expect(exportSampleRate(exportFormat('wav'), 96_000)).toBe(96_000);
  expect(estimateSize({ ...DEFAULT_AUDIO_EXPORT, quality: 16 }, 10, 44_100)).toBe(1_764_000);
  expect(estimateSize({ ...DEFAULT_AUDIO_EXPORT, format: 'mp3', quality: 128 }, 10, 44_100)).toBe(160_000);
});
