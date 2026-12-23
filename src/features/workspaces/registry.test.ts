import { expect, it } from 'vitest';
import { findWorkspace, availability, WORKSPACES } from './registry';

it('has six workspaces', () => expect(WORKSPACES).toHaveLength(6));

it.each([
  ['audio', 'Playback and editing work. More in Phases 5 and 6'],
  ['ai', 'Planned for Phase 14'],
  ['media', 'Ready to use'],
  ['export', 'Planned for Phases 7 and 13'],
])('describes the state of %s', (id, expected) => {
  const workspace = findWorkspace(id);
  expect(workspace && availability(workspace)).toBe(expected);
});
