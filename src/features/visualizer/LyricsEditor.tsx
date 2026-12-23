import { useRef, useState } from 'react';
import { buttonClass } from '@/components/ui/buttonStyles';
import { Field } from '@/components/ui/Field';
import { Section } from '@/components/ui/Section';
import type { Project } from '@/core/project/schema';
import type { Clip } from '@/core/timeline/timeline';
import { setVisual } from '@/core/visualizer/edit';
import { formatLyrics, parseLyrics } from '@/core/visualizer/lyrics';
import type { LyricLine, VisualSettings } from '@/core/visualizer/settings';
import { applyEdit } from '@/features/timeline/editCommands';
import { errorMessage } from '@/stores/errorMessage';
import { notify } from '@/stores/notificationStore';
import { usePlaybackStore } from '@/stores/playbackStore';

const MAX_BYTES = 2_000_000;

/** Lyrics as text with times, from a file, or timed by pressing a button along with the song. */
export function LyricsEditor({ project, clip, visual }: { project: Project; clip: Clip; visual: VisualSettings }) {
  const picker = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<string>();
  const [tapping, setTapping] = useState<{ words: string[]; done: LyricLine[] }>();
  const text = draft ?? formatLyrics(visual.lines);

  const store = (lines: LyricLine[]) => applyEdit(project.id, 'Lyrics', (p) => setVisual(p, clip.id, () => ({ lines })));
  async function save(source: string) {
    try {
      const lines = source.trim() ? parseLyrics(source, clip.duration) : [];
      if (await store(lines)) setDraft(undefined);
    } catch (error) {
      notify({ tone: 'error', title: 'The lyrics weren’t saved', detail: errorMessage(error) });
    }
  }
  async function load(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_BYTES) return notify({ tone: 'error', title: 'The lyrics weren’t loaded', detail: 'This file is too large for lyrics.' });
    await save(await file.text());
  }

  function start() {
    const words = visual.lines.map((line) => line.text).filter(Boolean);
    setTapping({ words, done: [] });
    const { seek, play } = usePlaybackStore.getState();
    seek(clip.start);
    play().catch((error: unknown) => notify({ tone: 'error', title: 'Playback didn’t start', detail: errorMessage(error) }));
  }
  function tap() {
    if (!tapping) return;
    const time = Math.round(usePlaybackStore.getState().getPosition() - clip.start);
    const done = [...tapping.done, { time, text: tapping.words[tapping.done.length] ?? '' }];
    if (done.length < tapping.words.length) setTapping({ ...tapping, done });
    else void finish(done);
  }
  /** Lines that were not reached keep their order and follow the last one. */
  async function finish(done: LyricLine[]) {
    usePlaybackStore.getState().pause();
    const last = done.at(-1)?.time ?? 0;
    const rest = (tapping?.words ?? []).slice(done.length);
    const step = Math.max(500_000, (clip.duration - last) / (rest.length + 1));
    setTapping(undefined);
    if (done.length > 0) await store([...done, ...rest.map((words, index) => ({ time: Math.round(last + step * (index + 1)), text: words }))]);
  }

  const next = tapping?.words[tapping.done.length];
  return (
    <Section title="Lyrics" initiallyOpen>
      {tapping ? (
        <div className="grid gap-2">
          <p className="text-[13px] text-muted">Press the button at the moment each line begins.</p>
          <button type="button" autoFocus className={buttonClass('primary', 'md', 'h-auto min-h-16 w-full py-2 whitespace-normal')} onClick={tap}>
            {next}
          </button>
          <p className="text-[13px] text-muted tabular-nums">
            Line {tapping.done.length + 1} of {tapping.words.length}
          </p>
          <button type="button" className={buttonClass('ghost', 'md', 'h-8 w-full')} onClick={() => void finish(tapping.done)}>
            Stop here
          </button>
        </div>
      ) : (
        <>
          <Field label="Lyrics, one line of the song on each line">
            {(props) => <textarea {...props} rows={7} className="field h-auto resize-y py-2 text-[13px]" placeholder={'[00:12.50] First line\n[00:16.00] Second line'} value={text} onChange={({ target }) => setDraft(target.value)} />}
          </Field>
          {draft !== undefined && (
            <button type="button" className={buttonClass('primary', 'md', 'h-8 w-full')} onClick={() => void save(draft)}>
              Save lyrics
            </button>
          )}
          <p className="text-[13px] text-muted">Lines without a time are spread evenly. Times count from the start of this clip.</p>
          <div className="grid grid-cols-2 gap-1.5">
            <button type="button" className={buttonClass('secondary', 'md', 'px-2 text-[13px]')} onClick={() => picker.current?.click()}>
              Load a file
            </button>
            <button type="button" disabled={visual.lines.length === 0 || draft !== undefined} className={buttonClass('secondary', 'md', 'px-2 text-[13px]')} onClick={start}>
              Set times by ear
            </button>
          </div>
          <input
            ref={picker}
            type="file"
            hidden
            accept=".lrc,.srt,.vtt,.txt"
            data-testid="lyrics-picker"
            onChange={(event) => {
              void load(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
        </>
      )}
    </Section>
  );
}
