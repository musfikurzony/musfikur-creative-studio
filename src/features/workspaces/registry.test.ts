import { expect, it } from 'vitest';
import { findWorkspace, phaseRange, WORKSPACES } from './registry';

it('has six workspaces', () => expect(WORKSPACES).toHaveLength(6));

it.each([
  ['audio', 'Phases 3–6'],
  ['media', 'Phase 2'],
  ['export', 'Phases 7 and 13'],
])('describes when %s is planned', (id, expected) => {
  const workspace = findWorkspace(id);
  expect(workspace && phaseRange(workspace)).toBe(expected);
});
