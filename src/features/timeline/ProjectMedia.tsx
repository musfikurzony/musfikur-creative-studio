import { ArrowDownToLine, AudioLines, Film, Image, Import, Plus } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { buttonClass } from '@/components/ui/buttonStyles';
import { Tip } from '@/components/ui/Tip';
import type { Project } from '@/core/project/schema';
import { formatDuration } from '@/features/media/formatMedia';
import { importMedia } from '@/features/media/importMedia';
import { ImportStatus } from '@/features/media/ImportStatus';
import { placeAt } from '@/core/timeline/edit';
import { addToEnd, DRAGGED_ASSET, hasSound } from './addFiles';
import { applyEdit } from './editCommands';
import { usePlaybackStore } from '@/stores/playbackStore';
import { useEditorStore } from '@/stores/editorStore';
import { useSmallCopyStore } from '@/stores/smallCopyStore';
import { useMediaStore } from '@/stores/mediaStore';

const ICONS = { audio: AudioLines, video: Film, image: Image };
const ICON_COLORS = { audio: 'text-audio', video: 'text-video', image: 'text-ink' };

interface Props {
  project: Project;
  /** Audio Studio lists everything with sound. Video Studio lists every file. */
  soundOnly: boolean;
}

/** The project's files, ready to be put on the timeline. */
export function ProjectMedia({ project, soundOnly }: Props) {
  const { items, importing, status, load } = useMediaStore();
  const picker = useRef<HTMLInputElement>(null);
  const copying = useSmallCopyStore((state) => state.working);
  const files = soundOnly
    ? project.assets.filter(({ id, kind }) => kind === 'audio' || (kind === 'video' && items.find((item) => item.id === id)?.audioCodec !== null))
    : project.assets;

  const missing = status === 'ready' ? files.filter(({ id }) => !items.some((item) => item.id === id)) : [];

  useEffect(() => {
    if (status === 'idle') void load();
  }, [status, load]);

  const addAtPlayhead = ({ id, name }: Project['assets'][number]) =>
    applyEdit(project.id, `Add ${name}`, (p) =>
      placeAt(p, id, usePlaybackStore.getState().getPosition(), useEditorStore.getState().trackId, { soundOnly, withSound: hasSound(id) }),
    );

  return (
    <section aria-label={soundOnly ? 'Sounds in this project' : 'Files in this project'}>
      <button type="button" className={buttonClass('secondary', 'md', 'w-full')} disabled={importing} onClick={() => picker.current?.click()}>
        <Import size={16} aria-hidden="true" /> {importing ? 'Importing…' : soundOnly ? 'Import audio' : 'Import media'}
      </button>
      <input
        ref={picker}
        type="file"
        multiple
        hidden
        accept={soundOnly ? 'audio/*,video/*,.mp3,.wav,.flac,.ogg,.m4a' : 'video/*,image/*,audio/*,.mov,.mkv'}
        data-testid={soundOnly ? 'audio-picker' : 'media-picker'}
        onChange={(event) => {
          void importMedia([...(event.target.files ?? [])], project.id);
          event.target.value = '';
        }}
      />
      <div className="-mt-2 empty:hidden">
        <ImportStatus />
      </div>
      {missing.length > 0 && !importing && (
        <div role="note" aria-label="Files that are not on this device" className="mt-3 rounded-md border border-line-strong/60 px-3 py-2 text-[13px]">
          <p>
            {missing.length === 1 ? 'This file isn’t' : `These ${missing.length} files aren’t`} on this device. Import {missing.length === 1 ? 'it' : 'them'} here, and the timeline finds {missing.length === 1 ? 'it' : 'them'}.
          </p>
          <ul className="mt-1 text-muted">
            {missing.slice(0, 8).map(({ id, name }) => (
              <li key={id} className="truncate" title={name}>
                {name}
              </li>
            ))}
            {missing.length > 8 && <li>and {missing.length - 8} more</li>}
          </ul>
        </div>
      )}
      {files.length === 0 ? (
        <p className="mt-3 text-[13px] text-muted">{soundOnly ? 'Audio in this project will be listed here.' : 'Videos, images and audio in this project will be listed here.'}</p>
      ) : (
        <>
          <p className="mt-3 text-[13px] text-muted">Drag a file onto the timeline, or press + to add it.</p>
          <ul className="mt-2 grid grid-cols-1 gap-1">
            {files.map((asset) => {
              const Icon = ICONS[asset.kind];
              const { id, name, duration } = asset;
              return (
                <li
                  key={id}
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer.setData(DRAGGED_ASSET, id);
                    event.dataTransfer.effectAllowed = 'copy';
                  }}
                  className="flex cursor-grab items-center gap-2 rounded-md bg-bg py-1 pr-1 pl-2.5"
                >
                  <Icon size={15} aria-hidden="true" className={`shrink-0 ${ICON_COLORS[asset.kind]}`} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate" title={name}>
                      {name}
                    </span>
                    {duration !== null && <span className="block text-[12px] text-muted tabular-nums">{formatDuration(duration)}</span>}
                    {copying?.id === id && !soundOnly && (
                      <span className="block text-[12px] text-muted tabular-nums" title="For a smooth preview. Exports use the original.">
                        Smaller copy {Math.round(copying.progress * 100)}%
                      </span>
                    )}
                  </span>
                  <Tip label="Add at the playhead, on a track with room">
                    <button type="button" aria-label={`Add ${name} at the playhead`} className={buttonClass('ghost', 'icon')} onClick={() => void addAtPlayhead(asset)}>
                      <ArrowDownToLine size={16} aria-hidden="true" />
                    </button>
                  </Tip>
                  <Tip label={soundOnly && asset.kind === 'video' ? 'Add its sound to the end of the timeline' : 'Add to the end of the timeline'}>
                    <button type="button" aria-label={`Add ${name} to timeline`} className={buttonClass('secondary', 'icon')} onClick={() => void addToEnd(project.id, asset, soundOnly)}>
                      <Plus size={17} aria-hidden="true" />
                    </button>
                  </Tip>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
