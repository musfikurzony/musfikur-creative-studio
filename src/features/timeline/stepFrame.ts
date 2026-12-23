import type { Project } from '@/core/project/schema';
import { timelineDuration } from '@/core/timeline/timeline';
import { frameToMicros, micros, microsToFrame } from '@/core/time/micros';
import { usePlaybackStore } from '@/stores/playbackStore';

/** Pauses and goes to the start of a frame before or after the current one. */
export function stepFrame(project: Project, by: number): void {
  const { getPosition, seek, pause } = usePlaybackStore.getState();
  const { frameRate } = project.settings;
  pause();
  const frame = Math.max(0, microsToFrame(getPosition(), frameRate) + by);
  seek(micros(Math.min(timelineDuration(project), frameToMicros(frame, frameRate))));
}
