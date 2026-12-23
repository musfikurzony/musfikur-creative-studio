import { Captions, Download } from 'lucide-react';
import { useRef } from 'react';
import { buttonClass } from '@/components/ui/buttonStyles';
import type { Project } from '@/core/project/schema';
import { formatSubtitles, parseSubtitles } from '@/core/text/subtitles';
import { TEXT_PRESETS, type TextPresetId } from '@/core/text/text';
import { addSubtitles, addText, cuesOf } from '@/core/timeline/edit';
import { tracksOf } from '@/core/timeline/tracks';
import { applyEdit } from '@/features/timeline/editCommands';
import { safeFileName, saveFile } from '@/services/saveFile';
import { useEditorStore } from '@/stores/editorStore';
import { errorMessage } from '@/stores/errorMessage';
import { notify } from '@/stores/notificationStore';
import { usePlaybackStore } from '@/stores/playbackStore';

const MAX_SUBTITLE_BYTES = 5_000_000;

/** Adding text and subtitles. */
export function TextTools({ project }: { project: Project }) {
  const picker = useRef<HTMLInputElement>(null);
  const trackId = useEditorStore((state) => state.trackId);
  const tracks = tracksOf(project, 'text');
  const track = tracks.find(({ id }) => id === trackId) ?? tracks[0];

  async function load(file: File | undefined) {
    if (!file) return;
    try {
      if (file.size > MAX_SUBTITLE_BYTES) throw new Error('This file is too large for subtitles.');
      const cues = parseSubtitles(await file.text());
      if (await applyEdit(project.id, 'Add subtitles', (p) => addSubtitles(p, cues))) notify({ tone: 'info', title: `${cues.length} ${cues.length === 1 ? 'subtitle' : 'subtitles'} added` });
    } catch (error) {
      notify({ tone: 'error', title: 'The subtitles weren’t added', detail: errorMessage(error) });
    }
  }

  return (
    <section aria-label="Text" className="mt-6 border-t border-line pt-4">
      <h3 className="font-medium">Text</h3>
      <p className="mt-1 mb-3 text-[13px] text-muted">Added at the playhead. Change the words in the Clip panel.</p>
      <div className="grid grid-cols-2 gap-1.5">
        {(Object.keys(TEXT_PRESETS) as TextPresetId[]).map((id) => (
          <button
            key={id}
            type="button"
            className={buttonClass('secondary', 'md', 'px-2 text-[13px]')}
            onClick={() => void applyEdit(project.id, 'Add text', (p) => addText(p, id, usePlaybackStore.getState().getPosition(), trackId))}
          >
            {TEXT_PRESETS[id].name}
          </button>
        ))}
      </div>
      <div className="mt-3 grid gap-1.5">
        <button type="button" className={buttonClass('ghost', 'md', 'h-8 justify-start gap-1.5 px-2 text-[13px]')} onClick={() => picker.current?.click()}>
          <Captions size={16} aria-hidden="true" /> Import subtitles (.srt, .vtt)
        </button>
        <input
          ref={picker}
          type="file"
          hidden
          accept=".srt,.vtt"
          data-testid="subtitle-picker"
          onChange={(event) => {
            void load(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
        {track && cuesOf(project, track.id).length > 0 && (
          <button
            type="button"
            className={buttonClass('ghost', 'md', 'h-8 justify-start gap-1.5 px-2 text-[13px]')}
            onClick={() => saveFile(new Blob([formatSubtitles(cuesOf(project, track.id))], { type: 'application/x-subrip' }), `${safeFileName(`${project.name} ${track.name}`)}.srt`)}
          >
            <Download size={16} aria-hidden="true" className="shrink-0" /> <span className="truncate">Save “{track.name}” as .srt</span>
          </button>
        )}
      </div>
    </section>
  );
}
