import { expect, it } from 'vitest';
import { sampleItem } from '@/test/mediaSamples';
import { addAssets, removeAsset } from '../project/assets';
import { createProject } from '../project/createProject';
import { defaultSettings } from '../project/presets';
import type { Project } from '../project/schema';
import { appendAudioClip, moveClip } from './edit';
import { EMPTY_HISTORY, HistoryMismatchError, planStep, record } from './history';

const start = addAssets(createProject('Demo', defaultSettings()), [sampleItem('a')]);
const added = appendAudioClip(start, 'a').project;
const clipId = added.clips[0]?.id ?? '';
const moved = moveClip(added, clipId, 5_000_000).project;
const history = record(record(EMPTY_HISTORY, 'Add', start, added), 'Move', added, moved);

const step = (project: Project, from: typeof history, direction: 'undo' | 'redo') => {
  const plan = planStep(from, direction);
  if (!plan) throw new Error('No such step');
  return { project: plan.apply(project), history: plan.history };
};

it('walks back and forward', () => {
  const one = step(moved, history, 'undo');
  expect(one.project.clips).toEqual(added.clips);
  const two = step(one.project, one.history, 'undo');
  expect(two.project.clips).toEqual([]);
  expect(planStep(two.history, 'undo')).toBeUndefined();
  const redone = step(step(two.project, two.history, 'redo').project, step(two.project, two.history, 'redo').history, 'redo');
  expect(redone.project.clips).toEqual(moved.clips);
});

it('forgets the redo steps after a new edit, and ignores edits without effect', () => {
  const { project, history: back } = step(moved, history, 'undo');
  expect(record(back, 'Nothing', project, project)).toBe(back);
  expect(record(back, 'Move', project, moved).future).toEqual([]);
});

it('keeps a newer name, and brings back a file that has left the project', () => {
  const emptied = step(step(moved, history, 'undo').project, step(moved, history, 'undo').history, 'undo');
  const without = { ...removeAsset(emptied.project, 'a'), name: 'New name' };
  const redone = step(without, emptied.history, 'redo').project;
  expect(redone.name).toBe('New name');
  expect(redone.assets.map((asset) => asset.id)).toEqual(['a']);
});

it('refuses to overwrite changes it does not know about', () => {
  expect(() => step(added, history, 'undo')).toThrow(HistoryMismatchError);
});
