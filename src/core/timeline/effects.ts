import type { Params } from '../dsp/types';
import { EditError } from '../project/EditError';
import { createId } from '../project/createProject';
import type { Project } from '../project/schema';
import type { EditResult } from './edit';

/** Stands in for a track where an effect applies to everything. */
export const MASTER = 'master';

export type Effect = Project['effects'][number];

export const effectsOn = (project: Pick<Project, 'effects'>, targetId: string): Effect[] => project.effects.filter((effect) => effect.targetId === targetId);

const requireUnlocked = (project: Project, targetId: string) => {
  const track = project.tracks.find((t) => t.id === targetId);
  if (track?.locked) throw new EditError(`“${track.name}” is locked. Unlock it to make changes.`);
};

const requireEffect = (project: Project, effectId: string): Effect => {
  const effect = project.effects.find((e) => e.id === effectId);
  if (!effect) throw new EditError('This effect is no longer in the project.');
  requireUnlocked(project, effect.targetId);
  return effect;
};

export function addEffect(project: Project, targetId: string, type: string): EditResult {
  requireUnlocked(project, targetId);
  return { project: { ...project, effects: [...project.effects, { id: createId(), targetId, type, enabled: true, params: {} }] } };
}

export function updateEffect(project: Project, effectId: string, change: { enabled?: boolean; params?: Params }): EditResult {
  const effect = requireEffect(project, effectId);
  const next = { ...effect, enabled: change.enabled ?? effect.enabled, params: { ...effect.params, ...change.params } };
  return { project: { ...project, effects: project.effects.map((e) => (e === effect ? next : e)) } };
}

export function removeEffect(project: Project, effectId: string): EditResult {
  const effect = requireEffect(project, effectId);
  return { project: { ...project, effects: project.effects.filter((e) => e !== effect) } };
}

/** Moves an effect earlier (-1) or later (1) among the effects of the same track. */
export function moveEffect(project: Project, effectId: string, by: -1 | 1): EditResult {
  const effect = requireEffect(project, effectId);
  const siblings = effectsOn(project, effect.targetId);
  const other = siblings[siblings.indexOf(effect) + by];
  if (!other) return { project };
  return { project: { ...project, effects: project.effects.map((e) => (e === effect ? other : e === other ? effect : e)) } };
}
