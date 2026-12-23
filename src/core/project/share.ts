type Plain = Record<string, unknown>;

const isPlain = (value: unknown): value is Plain => typeof value === 'object' && value !== null && !Array.isArray(value);
const idOf = (value: unknown) => (isPlain(value) && typeof value['id'] === 'string' ? value['id'] : undefined);

/**
 * `after`, but built from the objects of `before` wherever they say the same.
 *
 * Every project that is read from storage consists of new objects. Without this, moving one clip would redraw all
 * of them, and each step that can be undone would hold a whole copy of the project.
 */
export function share<T>(before: unknown, after: T): T {
  return reuse(before, after) as T;
}

function reuse(before: unknown, after: unknown): unknown {
  if (Object.is(before, after)) return before;
  if (Array.isArray(after)) {
    if (!Array.isArray(before)) return after;
    const byId = new Map(before.flatMap((item: unknown) => {
      const id = idOf(item);
      return id === undefined ? [] : [[id, item] as const];
    }));
    // Things that have an ID may have moved to another place in the list.
    const items = after.map((item: unknown, index) => reuse(byId.get(idOf(item) ?? '') ?? before[index], item));
    return items.length === before.length && items.every((item, index) => Object.is(item, before[index])) ? before : items;
  }
  if (!isPlain(after) || !isPlain(before)) return after;
  const keys = Object.keys(after);
  const result = Object.fromEntries(keys.map((key) => [key, reuse(before[key], after[key])]));
  return keys.length === Object.keys(before).length && keys.every((key) => key in before && Object.is(result[key], before[key])) ? before : result;
}
