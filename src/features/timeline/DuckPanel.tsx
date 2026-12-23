import { useState } from 'react';
import { buttonClass } from '@/components/ui/buttonStyles';
import { SelectField } from '@/components/ui/SelectField';
import { ValueSlider } from '@/components/ui/ValueSlider';
import { LEVEL_SECONDS } from '@/core/audio/analysis';
import type { Project } from '@/core/project/schema';
import { duckTrack, findSpeech } from '@/core/timeline/duck';
import { shownTracks } from '@/core/timeline/tracks';
import { hasSound, timelineDuration } from '@/core/timeline/timeline';
import { micros } from '@/core/time/micros';
import { analyzePart, partOf } from '@/features/analysis/mixJob';
import { errorMessage } from '@/stores/errorMessage';
import { notify } from '@/stores/notificationStore';
import { applyEdit } from './editCommands';

/** Turns music down wherever someone speaks on another track. */
export function DuckPanel({ project }: { project: Project }) {
  const [chosen, setChosen] = useState<{ music?: string; speech?: string }>({});
  const [amount, setAmount] = useState(12);
  const [progress, setProgress] = useState<number>();
  const tracks = shownTracks(project).filter((track) => project.clips.some((clip) => clip.trackId === track.id && hasSound(clip)));
  const [music, speech] = [
    tracks.find(({ id }) => id === chosen.music) ?? tracks.findLast(({ id }) => id !== chosen.speech),
    tracks.find(({ id }) => id === chosen.speech) ?? tracks.find(({ id }) => id !== (chosen.music ?? tracks.at(-1)?.id)),
  ];
  const options = tracks.map(({ id, name }) => [id, name] as const);

  async function duck() {
    if (!music || !speech) return;
    setProgress(0);
    try {
      const range = { start: micros(0), end: timelineDuration(project) };
      const { analysis } = await analyzePart(partOf(project, { range, trackId: speech.id }), project.settings.sampleRate, setProgress, new AbortController().signal);
      const spans = findSpeech(analysis.levels, LEVEL_SECONDS).map(({ start, end }) => ({ start: start * 1e6, end: end * 1e6 }));
      if (spans.length === 0) throw new Error(`No speech was found on “${speech.name}”.`);
      await applyEdit(project.id, 'Lower music under speech', (p) => duckTrack(p, music.id, spans, amount));
    } catch (error) {
      notify({ tone: 'error', title: 'The music wasn’t lowered', detail: errorMessage(error) });
    } finally {
      setProgress(undefined);
    }
  }

  return (
    <section aria-label="Lower music under speech" className="mt-6 border-t border-line pt-4">
      <h3 className="mb-3 font-medium">Lower music under speech</h3>
      {tracks.length < 2 ? (
        <p className="text-[13px] text-muted">Put music on one track and speech on another, then come back here.</p>
      ) : (
        <div className="grid gap-3">
          <SelectField label="Speech" value={speech?.id ?? ''} options={options} onChange={(id) => setChosen({ ...chosen, speech: id })} />
          <SelectField label="Music" value={music?.id ?? ''} options={options} onChange={(id) => setChosen({ ...chosen, music: id })} />
          <ValueSlider label="Lower by" value={amount} min={3} max={36} step={1} initial={12} format={(value) => `${value} dB`} onCommit={async (value) => setAmount(value)} />
          <button type="button" disabled={progress !== undefined || !music || !speech || music === speech} className={buttonClass('secondary', 'md', 'w-full')} onClick={() => void duck()}>
            {progress === undefined ? 'Lower the music' : `Listening… ${Math.round(progress * 100)}%`}
          </button>
          <p className="text-[13px] text-muted">Sets volume points on the music, in place of those it has. Do it again after moving the speech.</p>
        </div>
      )}
    </section>
  );
}
