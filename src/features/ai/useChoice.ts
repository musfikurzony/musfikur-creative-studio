import { useState } from 'react';
import { useEditorStore } from '@/stores/editorStore';

/** Keeps a choice from a list that can change. Starts with what is selected on the timeline. */
export function useChoice(ids: readonly string[], fallback?: string): [string | undefined, (id: string) => void] {
  const { clipId, trackId } = useEditorStore();
  const [chosen, choose] = useState<string>();
  const found = [chosen, clipId, trackId, fallback].find((id) => id !== undefined && ids.includes(id)) ?? ids[0];
  return [found, choose];
}
