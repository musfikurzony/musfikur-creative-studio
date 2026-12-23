import { useState } from 'react';
import { buttonClass } from '@/components/ui/buttonStyles';
import { SelectField } from '@/components/ui/SelectField';
import { fitToBeats } from '@/core/ai/beats';
import { timelineDuration } from '@/core/timeline/timeline';
import { tracksOf } from '@/core/timeline/tracks';
import { micros } from '@/core/time/micros';
import { analyzePart, partOf } from '@/features/analysis/mixJob';
import { useAiStore } from '@/stores/aiStore';
import type { HelperProps } from './helpers';
import { useChoice } from './useChoice';
import { change, count, tracksWithSound } from './work';

const EVERY = [['1', 'Every beat'], ['2', 'Every 2 beats'], ['4', 'Every 4 beats'], ['8', 'Every 8 beats'], ['16', 'Every 16 beats']] as const;

export function BeatsHelper({ project, id }: HelperProps) {
  const songs = tracksWithSound(project);
  const pictures = tracksOf(project, 'video').filter((track) => project.clips.some((clip) => clip.trackId === track.id && clip.assetId !== null));
  const [songId, setSongId] = useChoice(songs.map((track) => track.id), songs.find((track) => track.kind === 'audio')?.id);
  const [pictureId, setPictureId] = useChoice(pictures.map((track) => track.id));
  const [every, setEvery] = useState<string>('4');

  const start = () =>
    useAiStore.getState().run(id, project.id, async (report, signal) => {
      if (!songId || !pictureId) throw new Error('Choose the music and the pictures first.');
      report(0, 'Listening for the beat');
      const range = { start: micros(0), end: timelineDuration(project) };
      const { analysis } = await analyzePart(partOf(project, { trackId: songId, range }), project.settings.sampleRate, report, signal);
      if (analysis.tempo === null) throw new Error('No steady beat was found in this music.');
      const { frameRate } = project.settings;
      const { changed } = await change(project.id, 'Cut to the beat', (p) => fitToBeats(p, pictureId, analysis.beats.map((beat) => beat * 1e6), Number(every), frameRate));
      return `${count(changed, 'clip')} set to the beat, at about ${analysis.tempo} beats a minute.`;
    });

  if (songs.length === 0 || pictures.length === 0) return <p className="text-muted">Put music on an audio track and a few images or videos on a video track first.</p>;
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-3">
        <SelectField label="Music" value={songId ?? ''} options={songs.map((track) => [track.id, track.name] as const)} onChange={setSongId} />
        <SelectField label="Pictures" value={pictureId ?? ''} options={pictures.map((track) => [track.id, track.name] as const)} onChange={setPictureId} />
        <SelectField label="New picture" value={every} options={EVERY} onChange={setEvery} />
      </div>
      <p className="text-[13px] text-muted">The clips of the track follow each other without gaps or overlaps afterwards. Videos are only made shorter, never longer.</p>
      <button type="button" className={buttonClass('primary', 'md', 'justify-self-start')} onClick={() => void start()}>
        Cut to the beat
      </button>
    </>
  );
}
