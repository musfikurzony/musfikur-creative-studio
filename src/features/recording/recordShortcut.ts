import { useRecordingStore } from '@/stores/recordingStore';

/** Starts recording, or stops and saves. */
export function toggleRecording(projectId: string): void {
  const { status, start, stop } = useRecordingStore.getState();
  if (status === 'idle') void start(projectId);
  else void stop();
}
