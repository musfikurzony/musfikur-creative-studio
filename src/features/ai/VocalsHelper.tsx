import { buttonClass } from '@/components/ui/buttonStyles';
import { SelectField } from '@/components/ui/SelectField';
import { addEffect } from '@/core/timeline/effects';
import { useAiStore } from '@/stores/aiStore';
import type { HelperProps } from './helpers';
import { useChoice } from './useChoice';
import { change, tracksWithSound } from './work';

const EFFECTS = ['reduce-vocals', 'isolate-voice'];

export function VocalsHelper({ project, id }: HelperProps) {
  const tracks = tracksWithSound(project);
  const [trackId, setTrackId] = useChoice(tracks.map((track) => track.id));
  const active = project.effects.find((effect) => effect.targetId === trackId && EFFECTS.includes(effect.type));

  const use = (type: string | undefined, text: string) =>
    useAiStore.getState().run(id, project.id, async () => {
      if (!trackId) throw new Error('Choose a track first.');
      await change(project.id, 'Vocals', (p) => {
        const without = { ...p, effects: p.effects.filter((effect) => effect.targetId !== trackId || !EFFECTS.includes(effect.type)) };
        return type ? addEffect(without, trackId, type) : { project: without };
      });
      return text;
    });

  if (tracks.length === 0) return <p className="text-muted">Add a song to the timeline first.</p>;
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label="Song" value={trackId ?? ''} options={tracks.map((track) => [track.id, track.name] as const)} onChange={setTrackId} />
      </div>
      <p className="text-[13px] text-muted">Works with stereo songs where the voice is in the middle, which is usual. Some of the voice or its echo can stay, and drums in the middle change too.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={buttonClass('primary')} onClick={() => void use('reduce-vocals', 'The vocals are turned down. Play the song to hear it.')}>
          Turn vocals down
        </button>
        <button type="button" className={buttonClass('secondary')} onClick={() => void use('isolate-voice', 'Only the voice is left. Play the song to hear it.')}>
          Keep only the voice
        </button>
        {active && (
          <button type="button" className={buttonClass('ghost')} onClick={() => void use(undefined, 'The song sounds like the original again.')}>
            Back to the original
          </button>
        )}
      </div>
    </>
  );
}
