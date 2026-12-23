import { frameRateLabel, presetForCanvas } from '@/core/project/presets';
import type { ProjectSettings } from '@/core/project/schema';

export const describeCanvas = ({ canvas }: ProjectSettings): string =>
  `${presetForCanvas(canvas)?.label ?? 'Custom'}, ${canvas.width} × ${canvas.height}`;

export const describeSettings = (settings: ProjectSettings): string =>
  `${describeCanvas(settings)}, ${frameRateLabel(settings.frameRate)}`;

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
const absolute = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric' });

export function timeAgo(timestamp: number, now = Date.now()): string {
  const minutes = Math.floor((now - timestamp) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return relative.format(-minutes, 'minute');
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return relative.format(-hours, 'hour');
  const days = Math.floor(hours / 24);
  return days < 7 ? relative.format(-days, 'day') : absolute.format(timestamp);
}
