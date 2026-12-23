import { useState } from 'react';
import { buttonClass } from '@/components/ui/buttonStyles';
import { SelectField } from '@/components/ui/SelectField';
import { cleanVoice, quietestStretch } from '@/core/ai/cleanVoice';
import { LEVEL_SECONDS } from '@/core/audio/analysis';
import { timelineDuration } from '@/core/timeline/timeline';
import { micros } from '@/core/time/micros';
import { analyzePart, partOf } from '@/features/analysis/mixJob';
import { useAiStore } from '@/stores/aiStore';
import type { HelperProps } from './helpers';
import { useChoice } from './useChoice';
import { change, tracksWithSound } from './work';

const STRENGTHS = [['10', 'Light'], ['16', 'Normal'], ['26', 'Strong']] as const;

export function CleanVoiceHelper({ project, id }: HelperProps) {
  const tracks = tracksWithSound(project);
  const [trackId, setTrackId] = useChoice(tracks.map((track) => track.id));
  const [strength, setStrength] = useState<string>('16');

  const start = () =>
    useAiStore.getState().run(id, project.id, async (report, signal) => {
      if (!trackId) throw new Error('Choose a track first.');
      report(0, 'Looking for the noise');
      const { sampleRate } = project.settings;
      const range = { start: micros(0), end: timelineDuration(project) };
      const { analysis } = await analyzePart(partOf(project, { trackId, range }), sampleRate, report, signal);
      const quiet = quietestStretch(analysis.levels, LEVEL_SECONDS);
      if (!quiet) throw new Error('No moment without speech was found, so the noise can’t be told apart.');
      if (quiet.level < -72) return 'This recording has hardly any noise, so nothing was changed.';
      if (quiet.level > analysis.peak - 12) throw new Error('This sound has no quiet moment, so noise can’t be told apart from it.');
      const { noiseProfile } = await analyzePart(partOf(project, { trackId, range: { start: micros(quiet.start * 1e6), end: micros(quiet.end * 1e6) } }), sampleRate, () => undefined, signal, true);
      if (!noiseProfile) throw new Error('The noise couldn’t be learned.');
      await change(project.id, 'Clean up a voice', (p) => cleanVoice(p, trackId, noiseProfile, Number(strength)));
      return `Done. The noise was learned at ${quiet.start.toFixed(1)} seconds. You can change it under Effects in the Audio Studio.`;
    });

  if (tracks.length === 0) return <p className="text-muted">Add a sound or a video with speech to the timeline first.</p>;
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label="Track" value={trackId ?? ''} options={tracks.map((track) => [track.id, track.name] as const)} onChange={setTrackId} />
        <SelectField label="Strength" value={strength} options={STRENGTHS} onChange={setStrength} />
      </div>
      <p className="text-[13px] text-muted">For steady noise, such as a fan or a computer. It can’t remove other voices or traffic.</p>
      <button type="button" className={buttonClass('primary', 'md', 'justify-self-start')} onClick={() => void start()}>
        Clean up
      </button>
    </>
  );
}
