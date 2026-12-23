import { FileText } from 'lucide-react';
import { useState } from 'react';
import { buttonClass } from '@/components/ui/buttonStyles';
import { SelectField } from '@/components/ui/SelectField';
import { CAPTION_STYLES } from '@/core/ai/captions';
import { addSubtitles, cuesOf } from '@/core/timeline/edit';
import { timelineDuration } from '@/core/timeline/timeline';
import { tracksOf } from '@/core/timeline/tracks';
import { partOf } from '@/features/analysis/mixJob';
import { requestSubtitles } from '@/services/ai/requests';
import { filesFor } from '@/services/audio/mixFiles';
import { safeFileName, saveFile } from '@/services/saveFile';
import { useAiStore } from '@/stores/aiStore';
import type { HelperProps } from './helpers';
import { isWellKnown, languageName, LANGUAGES } from './languages';
import { useChoice } from './useChoice';
import { change, count, tracksWithSound } from './work';

const ALL = 'all';

export function SubtitlesHelper({ project, id }: HelperProps) {
  const tracks = tracksWithSound(project);
  const [trackId, setTrackId] = useChoice([...tracks.map((track) => track.id), ALL]);
  const [language, setLanguage] = useState<string>('en');
  const [translate, setTranslate] = useState(false);
  const [style, setStyle] = useState<keyof typeof CAPTION_STYLES>(project.settings.canvas.height > project.settings.canvas.width ? 'short' : 'full');
  const written = tracksOf(project, 'text').find((track) => track.name.startsWith('Subtitles') && cuesOf(project, track.id).length > 0);

  const start = () =>
    useAiStore.getState().run(id, project.id, async (report, signal) => {
      const range = { start: 0, end: timelineDuration(project) };
      const whole = { source: project, range };
      const { source } = trackId === ALL || !trackId ? whole : partOf(project, { trackId, range: { start: range.start as never, end: range.end as never } });
      const { tracks: heard, clips, effects } = source;
      const result = await requestSubtitles(
        { source: { tracks: heard, clips, effects }, files: await filesFor(source), range, language, translate: translate && language !== 'en', style: CAPTION_STYLES[style] },
        report,
        signal,
      );
      if (result.cues.length === 0) throw new Error('No speech was heard. Choose another track, or make the voice louder.');
      await change(project.id, 'Automatic subtitles', (p) => addSubtitles(p, result.cues));
      return `${count(result.cues.length, 'subtitle')} added in ${languageName(translate ? 'en' : result.language)}. Read them through: the model can mishear names and unclear words.`;
    });

  if (tracks.length === 0) return <p className="text-muted">Add a sound or a video with speech to the timeline first.</p>;
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-3">
        <SelectField label="Listen to" value={trackId ?? ALL} options={[...tracks.map((track) => [track.id, track.name] as const), [ALL, 'Everything']]} onChange={setTrackId} />
        <SelectField label="Language" value={language} options={LANGUAGES} onChange={setLanguage} />
        <SelectField label="Length" value={style} options={[['full', 'Full sentences'], ['short', 'A few words at a time']]} onChange={(value) => value && setStyle(value)} />
      </div>
      {language !== 'en' && (
        <label className="flex items-center gap-2.5">
          <input type="checkbox" className="size-4 accent-video" checked={translate} onChange={(event) => setTranslate(event.target.checked)} /> Translate to English
        </label>
      )}
      {!isWellKnown(language) && <p className="text-[13px] text-muted">In this language the model makes clearly more mistakes than in English.</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={buttonClass('primary')} onClick={() => void start()}>
          Write subtitles
        </button>
        {written && (
          <button
            type="button"
            className={buttonClass('ghost')}
            onClick={() =>
              saveFile(new Blob([`${cuesOf(project, written.id).map(({ text }) => text.replaceAll('\n', ' ')).join('\n')}\n`], { type: 'text/plain' }), `${safeFileName(`${project.name} ${written.name}`)}.txt`)
            }
          >
            <FileText size={16} aria-hidden="true" /> Save “{written.name}” as text
          </button>
        )}
      </div>
    </>
  );
}
