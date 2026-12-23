import { expect, it } from 'vitest';
import { share } from './share';

const project = () => ({ name: 'A', clips: [{ id: 'a', at: 1, keys: [{ t: 1 }] }, { id: 'b', at: 2, keys: [] as { t: number }[] }], size: { w: 1 } });

it('keeps the very same objects when nothing changed', () => {
  const before = project();
  expect(share(before, project())).toBe(before);
});

it('keeps what did not change, also when it moved within its list', () => {
  const before = project();
  const after = project();
  after.clips.reverse();
  (after.clips[1] as { at: number }).at = 9;
  const shared = share(before, after);
  expect(shared).toEqual(after);
  expect(shared.clips[0]).toBe(before.clips[1]);
  expect(shared.clips[1]?.keys).toBe(before.clips[0]?.keys);
  expect(shared.size).toBe(before.size);
});

it('notices removed and added parts', () => {
  const before = project();
  const after = { ...project(), clips: project().clips.slice(1) };
  expect(share(before, after)).toEqual(after);
  expect(share({ a: 1, b: undefined }, { a: 1 } as object)).toEqual({ a: 1 });
  expect(Object.keys(share({ a: 1, b: undefined }, { a: 1 } as object))).toEqual(['a']);
  expect(share([1, 2, 3], [1, 2])).toEqual([1, 2]);
  expect(share({ 0: 'x' }, ['x'])).toEqual(['x']);
  expect(share(null, { a: null })).toEqual({ a: null });
});
