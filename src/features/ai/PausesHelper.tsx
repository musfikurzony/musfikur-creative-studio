import { useState } from 'react';
import { buttonClass } from '@/components/ui/buttonStyles';
import { SelectField } from '@/components/ui/SelectField';
import { ValueSlider } from '@/components/ui/ValueSlider';
import { findPauses, removeTime, suggestLimit, wholeFrames, type PauseSettings } from '@/core/ai/pauses';
import { LEVEL_SECONDS } from '@/core/audio/analysis';
import type { Project } from '@/core/project/schema';
import { timelineDuration } from '@/core/timeline/timeline';
import { micros } from '@/core/time/micros';
import { analyzePart, partOf } from '@/features/analysis/mixJob';
import { useAiStore } from '@/stores/aiStore';
import type { HelperProps } from './helpers';
import { useChoice } from './useChoice';
import { change, count, tracksWithSound } from './work';

interface Heard {
  clips: Project['clips'];
  trackId: string;
  levels: Float32Array;
}

/** Kept for when the user goes elsewhere while it listens. */
let lastHeard: Heard | undefined;

export function PausesHelper({ project, id }: HelperProps) {
  const tracks = tracksWithSound(project);
  const [trackId, setTrackId] = useChoice(tracks.map((track) => track.id));
  const [scope, setScope] = useState<'all' | 'track'>('all');
  /** Only true for the clips as they were then. */
  const [heard, setHeard] = useState(lastHeard);
  const [settings, setSettings] = useState<PauseSettings>(() => ({ below: lastHeard ? suggestLimit(lastHeard.levels) : -40, shortest: 0.6, keep: 0.12 }));
  const levels = heard && heard.clips === project.clips && heard.trackId === trackId ? heard.levels : undefined;
  const pauses = levels ? wholeFrames(findPauses(levels, LEVEL_SECONDS, settings), project.settings.frameRate) : [];
  const seconds = pauses.reduce((sum, { start, end }) => sum + end - start, 0) / 1e6;
  const set = (key: keyof PauseSettings) => async (value: number) => setSettings((before) => ({ ...before, [key]: value }));

  const listen = () =>
    useAiStore.getState().run(id, project.id, async (report, signal) => {
      if (!trackId) throw new Error('Choose a track first.');
      report(0, 'Listening');
      const range = { start: micros(0), end: timelineDuration(project) };
      const { analysis } = await analyzePart(partOf(project, { trackId, range }), project.settings.sampleRate, report, signal);
      setHeard((lastHeard = { clips: project.clips, trackId, levels: analysis.levels }));
      setSettings((before) => ({ ...before, below: suggestLimit(analysis.levels) }));
      return 'Done listening. Set below what counts as a pause.';
    });

  const remove = () =>
    useAiStore.getState().run(id, project.id, async () => {
      await change(project.id, 'Remove pauses', (p) => removeTime(p, pauses, scope === 'track' ? trackId : undefined));
      return `${count(pauses.length, 'pause')} removed, ${seconds.toFixed(1)} seconds in all.`;
    });

  if (tracks.length === 0) return <p className="text-muted">Add a sound or a video with speech to the timeline first.</p>;
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label="Listen to" value={trackId ?? ''} options={tracks.map((track) => [track.id, track.name] as const)} onChange={setTrackId} />
        <SelectField label="Remove from" value={scope} options={[['all', 'Every track, so all stays together'], ['track', 'Only this track']]} onChange={(value) => value && setScope(value)} />
      </div>
      {levels ? (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <ValueSlider label="Quieter than" value={settings.below} min={-70} max={-10} step={1} initial={-40} format={(value) => `${value} dB`} onPreview={(value) => void set('below')(value)} onCommit={set('below')} />
            <ValueSlider label="Longer than" value={settings.shortest} min={0.2} max={3} step={0.1} initial={0.6} format={(value) => `${value.toFixed(1)} s`} onPreview={(value) => void set('shortest')(value)} onCommit={set('shortest')} />
            <ValueSlider label="Leave on each side" value={settings.keep} min={0} max={0.5} step={0.02} initial={0.12} format={(value) => `${value.toFixed(2)} s`} onPreview={(value) => void set('keep')(value)} onCommit={set('keep')} />
          </div>
          <p data-testid="pauses-found">{pauses.length === 0 ? 'No pauses with these settings.' : `${count(pauses.length, 'pause')} found, ${seconds.toFixed(1)} seconds in all.`}</p>
          <button type="button" disabled={pauses.length === 0} className={buttonClass('primary', 'md', 'justify-self-start')} onClick={() => void remove()}>
            Remove them
          </button>
        </>
      ) : (
        <button type="button" className={buttonClass('primary', 'md', 'justify-self-start')} onClick={() => void listen()}>
          Find pauses
        </button>
      )}
    </>
  );
}
