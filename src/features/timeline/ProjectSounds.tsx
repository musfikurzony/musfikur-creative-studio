import { AudioLines, Import, Plus } from 'lucide-react';
import { useRef } from 'react';
import { buttonClass } from '@/components/ui/buttonStyles';
import { Tip } from '@/components/ui/Tip';
import type { Project } from '@/core/project/schema';
import { formatDuration } from '@/features/media/formatMedia';
import { importMedia } from '@/features/media/importMedia';
import { ImportStatus } from '@/features/media/ImportStatus';
import { useEditorStore } from '@/stores/editorStore';
import { errorMessage } from '@/stores/errorMessage';
import { useMediaStore } from '@/stores/mediaStore';
import { notify } from '@/stores/notificationStore';
import { useProjectStore } from '@/stores/projectStore';

/** The project's audio files, ready to be put on the timeline. */
export function ProjectSounds({ project }: { project: Project }) {
  const sounds = project.assets.filter((asset) => asset.kind === 'audio');
  const importing = useMediaStore((state) => state.importing);
  const picker = useRef<HTMLInputElement>(null);

  async function add(assetId: string) {
    try {
      const clipId = await useProjectStore.getState().addAudioClip(project.id, assetId, useEditorStore.getState().trackId);
      useEditorStore.getState().selectClip(clipId);
    } catch (error) {
      notify({ tone: 'error', title: 'The sound wasn’t added', detail: errorMessage(error) });
    }
  }

  return (
    <section aria-label="Sounds in this project">
      <button type="button" className={buttonClass('secondary', 'md', 'w-full')} disabled={importing} onClick={() => picker.current?.click()}>
        <Import size={16} aria-hidden="true" /> {importing ? 'Importing…' : 'Import audio'}
      </button>
      <input
        ref={picker}
        type="file"
        multiple
        hidden
        accept="audio/*,.mp3,.wav,.flac,.ogg,.m4a"
        data-testid="audio-picker"
        onChange={(event) => {
          void importMedia([...(event.target.files ?? [])], project.id);
          event.target.value = '';
        }}
      />
      <div className="-mt-2 empty:hidden">
        <ImportStatus />
      </div>
      {sounds.length === 0 ? (
        <p className="mt-3 text-[13px] text-muted">Audio in this project will be listed here.</p>
      ) : (
        <ul className="mt-3 grid gap-1">
          {sounds.map(({ id, name, duration }) => (
            <li key={id} className="flex items-center gap-2 rounded-md bg-bg py-1 pr-1 pl-2.5">
              <AudioLines size={15} aria-hidden="true" className="shrink-0 text-audio" />
              <span className="min-w-0 flex-1">
                <span className="block truncate" title={name}>
                  {name}
                </span>
                {duration !== null && <span className="block text-[12px] text-muted tabular-nums">{formatDuration(duration)}</span>}
              </span>
              <Tip label="Add to timeline">
                <button type="button" aria-label={`Add ${name} to timeline`} className={buttonClass('ghost', 'icon')} onClick={() => void add(id)}>
                  <Plus size={17} aria-hidden="true" />
                </button>
              </Tip>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
