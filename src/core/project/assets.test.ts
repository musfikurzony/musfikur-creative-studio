import { expect, it } from 'vitest';
import type { MediaItem } from '../media/schema';
import { PLAIN_SOUND } from '../timeline/timeline';
import { micros } from '../time/micros';
import { addAssets, removeAsset } from './assets';
import { createProject } from './createProject';
import { parseProject } from './migrations';
import { defaultSettings } from './presets';

const song = {
  id: 'song',
  kind: 'audio',
  name: 'song.mp3',
  mimeType: 'audio/mpeg',
  sizeBytes: 10,
  duration: micros(5),
} as MediaItem;
const project = createProject('Demo', defaultSettings());

it('adds a file once and keeps the project valid', () => {
  const once = addAssets(project, [song]);
  expect(addAssets(once, [song])).toBe(once);
  expect(parseProject(once).assets).toHaveLength(1);
});

it('removes a file unless the timeline uses it', () => {
  const withSong = addAssets(project, [song]);
  expect(removeAsset(withSong, 'song').assets).toEqual([]);
  const zero = micros(0);
  const clip = { id: 'c', trackId: 't', assetId: 'song', start: zero, duration: micros(5), sourceStart: zero, fadeIn: zero, fadeOut: zero, reversed: false, ...PLAIN_SOUND };
  expect(() => removeAsset({ ...withSong, clips: [clip] }, 'song')).toThrow('Remove its clips first');
});
