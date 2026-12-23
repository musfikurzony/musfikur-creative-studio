import { AudioLines } from 'lucide-react';
import { useState } from 'react';
import { buttonClass } from '@/components/ui/buttonStyles';
import type { Project } from '@/core/project/schema';
import { MASTER, updateEffect, type Effect } from '@/core/timeline/effects';
import { analyzePart, partOf } from '@/features/analysis/mixJob';
import { applyEdit } from '@/features/timeline/editCommands';
import { errorMessage } from '@/stores/errorMessage';
import { useEditorStore } from '@/stores/editorStore';
import { notify } from '@/stores/notificationStore';

/** Noise reduction needs an example of the noise before it can do anything. */
export function LearnNoise({ project, effect }: { project: Project; effect: Effect }) {
  const [busy, setBusy] = useState(false);
  const range = useEditorStore((state) => state.range);
  const learned = typeof effect.params['profile'] === 'string';
  const onMaster = effect.targetId === MASTER;

  async function learn() {
    if (!range) return;
    setBusy(true);
    try {
      const part = onMaster
        ? { source: { ...project, effects: project.effects.filter((e) => e.targetId !== MASTER) }, range }
        : partOf(project, { trackId: effect.targetId, range });
      const { noiseProfile } = await analyzePart(part, project.settings.sampleRate, () => undefined, new AbortController().signal, true);
      if (!noiseProfile) throw new Error('Select at least half a second of noise.');
      await applyEdit(project.id, 'Learn noise', (p) => updateEffect(p, effect.id, { params: { profile: noiseProfile } }));
    } catch (error) {
      notify({ tone: 'error', title: 'The noise wasn’t learned', detail: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pt-1 pb-2">
      <p className="mb-2 text-[13px] text-muted">
        {learned
          ? 'Noise learned. To learn it again, select another part with only noise.'
          : 'Doesn’t do anything yet. Select a part with only the noise, about a second long, then press the button.'}
      </p>
      <button type="button" disabled={!range || busy} className={buttonClass('secondary', 'md', 'h-8 px-2.5')} onClick={() => void learn()}>
        <AudioLines size={15} aria-hidden="true" /> {busy ? 'Listening…' : 'Learn noise from selection'}
      </button>
    </div>
  );
}
