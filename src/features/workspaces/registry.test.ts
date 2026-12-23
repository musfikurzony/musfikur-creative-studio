import { expect, it } from 'vitest';
import { findWorkspace, availability, WORKSPACES } from './registry';

it('has six workspaces', () => expect(WORKSPACES).toHaveLength(6));

it.each([
  ['audio', 'Ready to use'],
  ['visualizer', 'Ready to use'],
  ['ai', 'Ready to use. More in Phase 15'],
  ['media', 'Ready to use'],
  ['export', 'Ready to use'],
])('describes the state of %s', (id, expected) => {
  const workspace = findWorkspace(id);
  expect(workspace && availability(workspace)).toBe(expected);
});
