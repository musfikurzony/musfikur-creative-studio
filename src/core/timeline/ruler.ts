const STEPS = [0.01, 0.05, 0.1, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600, 7200];
const MIN_LABEL_GAP = 84;

const MIN_GRID_GAP = 18;

export interface Tick {
  seconds: number;
  label: string;
}

/** The finest division of the ruler's step that can still be told apart. Clips snap to it. */
export function gridStep(pixelsPerSecond: number): number {
  const { step } = rulerTicks(0, 0, pixelsPerSecond);
  const divides = (s: number) => Math.abs(step / s - Math.round(step / s)) < 1e-9;
  return STEPS.find((s) => s * pixelsPerSecond >= MIN_GRID_GAP && divides(s)) ?? step;
}

/** Evenly spaced labels for the visible part of the timeline, never closer than they can be read. */
export function rulerTicks(startSeconds: number, endSeconds: number, pixelsPerSecond: number): { step: number; ticks: Tick[] } {
  const step = STEPS.find((s) => s * pixelsPerSecond >= MIN_LABEL_GAP) ?? 7200;
  const ticks: Tick[] = [];
  // Counting in whole steps avoids adding up rounding errors.
  for (let n = Math.max(0, Math.floor(startSeconds / step)); n * step <= endSeconds; n++) {
    ticks.push({ seconds: n * step, label: label(n * step, step) });
  }
  return { step, ticks };
}

function label(seconds: number, step: number): string {
  const digits = step >= 1 ? 0 : step >= 0.1 ? 1 : 2;
  const units = Math.round(seconds * 10 ** digits);
  const whole = Math.floor(units / 10 ** digits);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const pad = (value: number) => String(value).padStart(2, '0');
  const clock = hours ? `${hours}:${pad(minutes)}:${pad(whole % 60)}` : `${minutes}:${pad(whole % 60)}`;
  return digits ? `${clock}.${String(units % 10 ** digits).padStart(digits, '0')}` : clock;
}
