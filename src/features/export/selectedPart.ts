import { useEditorStore } from '@/stores/editorStore';

/** A stretch of time selected in the editor is probably what should be exported. */
export function selectedPart(end: number): { start: number; end: number } | undefined {
  const { range } = useEditorStore.getState();
  return range && range.start < end ? { start: range.start, end: Math.min(range.end, end) } : undefined;
}
