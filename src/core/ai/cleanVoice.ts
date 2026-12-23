import type { Project } from '../project/schema';
import type { EditResult } from '../timeline/edit';
import { addEffect, updateEffect } from '../timeline/effects';
import type { Params } from '../dsp/types';

const WINDOW_SECONDS = 0.8;
/** Digital silence between clips says nothing about the noise in them. */
const NOTHING = -90;

/** The quietest stretch in which something is still heard, in seconds. That is the sound of the room. */
export function quietestStretch(levels: Float32Array, step: number): { start: number; end: number; level: number } | undefined {
  const length = Math.round(WINDOW_SECONDS / step);
  let best: { start: number; end: number; level: number } | undefined;
  for (let at = 0; at + length <= levels.length; at++) {
    const part = levels.subarray(at, at + length);
    if (part.some((level) => level < NOTHING)) continue;
    // One loud moment makes a stretch useless.
    const level = part.reduce((most, value) => Math.max(most, value), -Infinity);
    if (!best || level < best.level) best = { start: at * step, end: (at + length) * step, level };
  }
  return best;
}

/** Puts the effects on a track that remove rumble and a learned noise. They can be changed or removed like any other. */
export function cleanVoice(source: Project, trackId: string, profile: string, strength: number): EditResult {
  const add = (project: Project, type: string, params: Params) => {
    // An effect that is there from an earlier time is set again instead of being added twice.
    const old = project.effects.find((effect) => effect.targetId === trackId && effect.type === type);
    const after = old ? project : addEffect(project, trackId, type).project;
    const effect = old ?? after.effects.at(-1);
    return effect ? updateEffect(after, effect.id, { enabled: true, params }).project : after;
  };
  return { project: add(add(source, 'high-pass', { frequency: 80 }), 'noise-reduction', { profile, reduction: strength }) };
}
