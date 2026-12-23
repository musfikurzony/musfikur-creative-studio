import { expect, it } from 'vitest';
import { findWorkspace, availability, WORKSPACES } from './registry';

it('has six workspaces', () => expect(WORKSPACES).toHaveLength(6));

it.each([
  ['audio', 'Ready to use'],
  ['visualizer', 'Ready to use'],
  ['ai', 'Planned for Phase 14'],
  ['media', 'Ready to use'],
  ['export', 'Audio export works. More in Phase 13'],
])('describes the state of %s', (id, expected) => {
  const workspace = findWorkspace(id);
  expect(workspace && availability(workspace)).toBe(expected);
});
