import { expect, it } from 'vitest';
import { appendAudioClip, moveClip } from '@/core/timeline/edit';
import { addEffect, MASTER, moveEffect, removeEffect, updateEffect } from '@/core/timeline/effects';
import { addTrack, removeTrack, updateTrack } from '@/core/timeline/tracks';
import { addAssets } from '@/core/project/assets';
import { micros } from '@/core/time/micros';
import { createProject } from '@/core/project/createProject';
import { defaultSettings } from '@/core/project/presets';
import type { Project } from '@/core/project/schema';
import { sampleItem } from '@/test/mediaSamples';
import { renderMix } from './MixRenderer';
import type { AudioReader } from './openAudio';

const RATE = 48_000;
const S = 1_000_000;
/** A constant level makes sums easy to check. `a` is 0.25 and `b` is 0.5. */
const reader = (level: number): AudioReader => ({
  sampleRate: RATE,
  channelCount: 1,
  duration: 1000,
  close: () => undefined,
  async *read() {
    for (;;) yield [new Float32Array(1000).fill(level)];
  },
});

async function render(project: Project, start: number, end: number) {
  const [left, right]: [number[], number[]] = [[], []];
  for await (const [l, r] of renderMix(project, { start: start * S, end: end * S }, RATE, async (id) => reader(id === 'a' ? 0.25 : 0.5))) {
    left.push(...l);
    right.push(...r);
  }
  return { left, right, at: (seconds: number) => left[Math.round((seconds - start) * RATE)] };
}

const base = addAssets(createProject('Demo', defaultSettings()), [sampleItem('a'), sampleItem('b')]);
const one = addTrack(base);
const two = addTrack(one.project);
const [first, second] = [one.track.id, two.track.id];
const both = appendAudioClip(appendAudioClip(two.project, 'a', first).project, 'b', second).project;
const project = moveClip(both, both.clips.find((clip) => clip.assetId === 'b')?.id ?? '', S).project;

it('adds tracks together at the right moment and with the right length', async () => {
  const mix = await render(project, 0, 2);
  expect(mix.left).toHaveLength(2 * RATE);
  expect([mix.left[RATE - 1], mix.left[RATE]]).toEqual([0.25, 0.75]);
  expect((await render(project, 0.5, 1.25)).at(1)).toBe(0.75);
});

it('follows volume, pan, mute and solo', async () => {
  const change = (id: string, next: Parameters<typeof updateTrack>[2]) => render(updateTrack(project, id, next).project, 1, 1.1);
  expect((await change(second, { volume: -6 })).left[9]).toBeCloseTo(0.25 + 0.5 * 10 ** (-6 / 20), 5);
  expect((await change(second, { muted: true })).left[9]).toBeCloseTo(0.25);
  expect((await change(second, { solo: true })).left[9]).toBeCloseTo(0.5);
  const panned = await change(second, { pan: 1 });
  expect([panned.left[9], panned.right[9]].map((x) => Math.round((x ?? 0) * 1000))).toEqual([250, 1250]);
});

it('runs effects on tracks and on the mix, and keeps tracks together', async () => {
  // The limiter makes the first track 5 ms late. The other one must wait, and the file must not be late at all.
  const limited = await render(addEffect(project, first, 'limiter').project, 0, 2);
  expect(limited.left).toHaveLength(2 * RATE);
  expect(limited.left[0]).toBeCloseTo(0.25, 5);
  expect([limited.left[RATE - 1], limited.left[RATE]].map((x) => Math.round((x ?? 0) * 1e4))).toEqual([2500, 7500]);
  const added = addEffect(project, MASTER, 'amplify').project;
  const louder = updateEffect(added, added.effects[0]?.id ?? '', { params: { gain: 20 } }).project;
  expect((await render(louder, 1, 1.1)).left[4000]).toBeCloseTo(7.5, 3);
  const off = updateEffect(louder, added.effects[0]?.id ?? '', { enabled: false }).project;
  expect((await render(off, 1, 1.1)).left[4000]).toBeCloseTo(0.75, 5);
});

it('includes the echo of what came before the selection', async () => {
  const short = { ...project, clips: project.clips.map((clip) => ({ ...clip, duration: micros(S) })) };
  const echoing = addEffect(short, second, 'echo').project;
  // Both sounds are over at 2 s. The echo of the second is not.
  expect((await render(short, 2.1, 2.2)).at(2.15)).toBe(0);
  expect(Math.abs((await render(echoing, 2.1, 2.2)).at(2.15) ?? 0)).toBeGreaterThan(0.1);
});

it('adds, orders and removes effects, and forgets those of a deleted track', () => {
  const list = addEffect(addEffect(project, first, 'echo').project, first, 'reverb').project;
  const [echo] = list.effects;
  expect(moveEffect(list, echo?.id ?? '', 1).project.effects.map((e) => e.type)).toEqual(['reverb', 'echo']);
  expect(removeEffect(list, echo?.id ?? '').project.effects.map((e) => e.type)).toEqual(['reverb']);
  expect(removeTrack(list, first).project.effects).toEqual([]);
  expect(() => addEffect(updateTrack(list, first, { locked: true }).project, first, 'echo')).toThrow('locked');
});
