import { Import, Search } from 'lucide-react';
import { useEffect, useRef, useState, type DragEvent } from 'react';
import { buttonClass } from '@/components/ui/buttonStyles';
import { cx } from '@/components/ui/cx';
import { StateMessage } from '@/components/ui/StateMessage';
import { mediaKinds, type MediaItem, type MediaKind } from '@/core/media/schema';
import type { Project } from '@/core/project/schema';
import { useMediaStore } from '@/stores/mediaStore';
import { droppedFiles, importMedia } from './importMedia';
import { ImportStatus } from './ImportStatus';
import { MediaCard, MissingMediaCard } from './MediaCard';
import { StorageMeter } from './StorageMeter';

// Only a hint for the file picker. Every file is checked by its content.
const ACCEPT = 'audio/*,video/*,image/png,image/jpeg,image/webp,image/gif,image/avif,.mp3,.wav,.flac,.ogg,.m4a,.mp4,.mov,.webm,.mkv';

const KIND_LABELS: Record<MediaKind, string> = { audio: 'Audio', video: 'Video', image: 'Images' };

const SORTS = {
  newest: { label: 'Newest', compare: (a: MediaItem, b: MediaItem) => b.importedAt - a.importedAt },
  name: {
    label: 'Name',
    compare: (a: MediaItem, b: MediaItem) => a.name.localeCompare(b.name, undefined, { numeric: true }),
  },
  largest: { label: 'Largest', compare: (a: MediaItem, b: MediaItem) => b.sizeBytes - a.sizeBytes },
};
type Sort = keyof typeof SORTS;

export function MediaLibraryPage({ project }: { project: Project | undefined }) {
  const { items, status, error, load } = useMediaStore();
  const [scope, setScope] = useState<'project' | 'all'>('project');
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<MediaKind | 'all'>('all');
  const [sort, setSort] = useState<Sort>('newest');
  const picker = useRef<HTMLInputElement>(null);
  const { dragging, dropProps } = useFileDrop((files) => void importMedia(files, project?.id));

  useEffect(() => void load(), [load]);

  const inProject = project && scope === 'project' ? new Set(project.assets.map((asset) => asset.id)) : undefined;
  const matches = (name: string, itemKind: MediaKind) =>
    (kind === 'all' || kind === itemKind) && name.toLowerCase().includes(query.trim().toLowerCase());
  const scoped = inProject ? items.filter((item) => inProject.has(item.id)) : items;
  const visible = scoped.filter((item) => matches(item.name, item.kind)).sort(SORTS[sort].compare);
  const known = new Set(items.map((item) => item.id));
  const missing =
    inProject && project && status === 'ready' ? project.assets.filter((asset) => !known.has(asset.id)) : [];
  const visibleMissing = missing.filter((asset) => matches(asset.name, asset.kind));
  const isEmpty = scoped.length + missing.length === 0;

  const importButton = (
    <button type="button" className={buttonClass('primary')} onClick={() => picker.current?.click()}>
      <Import size={16} aria-hidden="true" /> Import files
    </button>
  );

  return (
    <div className="relative min-h-full" {...dropProps}>
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <div className="mr-auto">
            <h1 className="font-wide text-2xl">Media Library</h1>
            <StorageMeter />
          </div>
          {!isEmpty && importButton}
          <input
            ref={picker}
            type="file"
            multiple
            hidden
            accept={ACCEPT}
            data-testid="file-picker"
            onChange={(event) => {
              void importMedia([...(event.target.files ?? [])], project?.id);
              // Allows choosing the same file again.
              event.target.value = '';
            }}
          />
        </div>

        <ImportStatus />

        {project && (
          <div role="group" aria-label="Show" className="mt-5 inline-flex rounded-md border border-line-strong/60 p-0.5">
            {(['project', 'all'] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={scope === value}
                className={cx('h-8 rounded-sm px-3 pointer-coarse:h-10', scope === value ? 'bg-raised text-ink' : 'text-muted hover:text-ink')}
                onClick={() => setScope(value)}
              >
                {value === 'project' ? `This project (${project.assets.length})` : `All media (${items.length})`}
              </button>
            ))}
          </div>
        )}

        {!isEmpty && (
          <div className="mt-5 flex flex-wrap gap-2">
            <label className="relative min-w-full flex-1 sm:max-w-72 sm:min-w-0">
              <span className="sr-only">Search media</span>
              <Search size={15} aria-hidden="true" className="absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
              <input
                type="search"
                placeholder="Search media"
                className="field pl-9"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            <label>
              <span className="sr-only">Type</span>
              <select className="field" value={kind} onChange={(event) => setKind(event.target.value as MediaKind | 'all')}>
                <option value="all">All types</option>
                {mediaKinds.map((value) => (
                  <option key={value} value={value}>
                    {KIND_LABELS[value]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="sr-only">Sort by</span>
              <select className="field" value={sort} onChange={(event) => setSort(event.target.value as Sort)}>
                {Object.entries(SORTS).map(([key, { label }]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}

        {status === 'error' ? (
          <StateMessage
            title="Your media can’t be loaded"
            actions={
              <button type="button" className={buttonClass()} onClick={() => void load()}>
                Try again
              </button>
            }
          >
            <p>{error}</p>
          </StateMessage>
        ) : status !== 'ready' ? (
          <p className="py-10 text-center text-muted">Loading media…</p>
        ) : isEmpty ? (
          <div className="mt-6 rounded-lg border border-dashed border-line-strong">
            <StateMessage title={inProject ? 'No media in this project yet' : 'No media yet'} actions={importButton}>
              <p>
                Drop files here or choose them. MP3, WAV, FLAC, MP4, WebM, MOV and images work. Files stay on this device, and your
                originals are never changed.
              </p>
              {inProject && items.length > 0 && (
                <p className="mt-2">You can also add files you already have from All media.</p>
              )}
            </StateMessage>
          </div>
        ) : visible.length + visibleMissing.length === 0 ? (
          <StateMessage
            title="No media matches"
            actions={
              <button
                type="button"
                className={buttonClass()}
                onClick={() => {
                  setQuery('');
                  setKind('all');
                }}
              >
                Clear filters
              </button>
            }
          />
        ) : (
          <ul className="mt-5 grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-4">
            {project && visibleMissing.map((asset) => <MissingMediaCard key={asset.id} asset={asset} project={project} />)}
            {visible.map((item) => (
              <MediaCard key={item.id} item={item} project={project} />
            ))}
          </ul>
        )}
      </div>
      {dragging && (
        <div className="pointer-events-none absolute inset-2 grid place-items-center rounded-lg border-2 border-dashed border-video bg-bg/85">
          <p className="text-lg font-semibold">Drop files to import</p>
        </div>
      )}
    </div>
  );
}

function useFileDrop(onFiles: (files: File[]) => void) {
  // Counts nested enter and leave events, which fire for every child element.
  const depth = useRef(0);
  const [dragging, setDragging] = useState(false);
  const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes('Files');

  return {
    dragging,
    dropProps: {
      onDragEnter(event: DragEvent) {
        if (!hasFiles(event)) return;
        event.preventDefault();
        depth.current += 1;
        setDragging(true);
      },
      onDragOver(event: DragEvent) {
        if (!hasFiles(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
      },
      onDragLeave(event: DragEvent) {
        if (!hasFiles(event)) return;
        depth.current -= 1;
        if (depth.current <= 0) {
          depth.current = 0;
          setDragging(false);
        }
      },
      onDrop(event: DragEvent) {
        if (!hasFiles(event)) return;
        event.preventDefault();
        depth.current = 0;
        setDragging(false);
        onFiles(droppedFiles(event.dataTransfer));
      },
    },
  };
}
