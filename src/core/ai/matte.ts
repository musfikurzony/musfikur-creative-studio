/** Fainter than this does not connect one part to another. */
const FAINT = 0.05;
/** Parts smaller than this share of the largest one are mistakes, not a second person. */
const SMALL = 0.12;

/** Removes loose scraps from a cut-out: things in the background that the model took for part of a person. */
export function withoutScraps(values: Float32Array, width: number): Float32Array {
  const parts = new Int32Array(values.length);
  const weights = [0];
  const waiting: number[] = [];
  for (let start = 0; start < values.length; start++) {
    if (parts[start] !== 0 || (values[start] as number) < FAINT) continue;
    const part = weights.length;
    let weight = 0;
    parts[start] = part;
    waiting.push(start);
    for (let at = waiting.pop(); at !== undefined; at = waiting.pop()) {
      weight += values[at] as number;
      const x = at % width;
      for (const next of [x > 0 ? at - 1 : -1, x < width - 1 ? at + 1 : -1, at - width, at + width]) {
        if (next < 0 || next >= values.length || parts[next] !== 0 || (values[next] as number) < FAINT) continue;
        parts[next] = part;
        waiting.push(next);
      }
    }
    weights.push(weight);
  }
  const least = Math.max(...weights) * SMALL;
  return values.map((value, i) => ((weights[parts[i] as number] as number) >= least ? value : 0));
}
