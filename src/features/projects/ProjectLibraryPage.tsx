import { ArchiveRestore, Plus, Search } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { buttonClass } from '@/components/ui/buttonStyles';
import { StateMessage } from '@/components/ui/StateMessage';
import type { ProjectSummary } from '@/core/project/schema';
import { errorMessage } from '@/stores/errorMessage';
import { notify } from '@/stores/notificationStore';
import { useProjectStore } from '@/stores/projectStore';
import { openBackup } from './backupActions';
import { describeSettings, timeAgo } from './format';
import { FrameOutline } from './FrameOutline';
import { ProjectMenu } from './ProjectMenu';

const SORTS = {
  edited: { label: 'Last edited', compare: (a: ProjectSummary, b: ProjectSummary) => b.updatedAt - a.updatedAt },
  created: { label: 'Newest', compare: (a: ProjectSummary, b: ProjectSummary) => b.createdAt - a.createdAt },
  name: {
    label: 'Name',
    compare: (a: ProjectSummary, b: ProjectSummary) => a.name.localeCompare(b.name, undefined, { numeric: true }),
  },
};
type Sort = keyof typeof SORTS;

export function ProjectLibraryPage() {
  const library = useProjectStore((state) => state.library);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>('edited');

  const visible = library.projects
    .filter((project) => project.name.toLowerCase().includes(query.trim().toLowerCase()))
    .sort(SORTS[sort].compare);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <title>Projects · Musfikur Creative Studio</title>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-wide mr-auto text-2xl">Projects</h1>
        <OpenBackupButton />
        <Link to="/projects/new" className={buttonClass('primary')}>
          <Plus size={16} aria-hidden="true" /> New project
        </Link>
      </div>

      {library.unreadable.length > 0 && (
        <div role="alert" className="mt-5 rounded-md border border-danger/60 px-4 py-3">
          <p className="font-medium">Some projects can’t be opened. Their data has been left untouched.</p>
          <ul className="mt-1 text-[13px] text-muted">
            {library.unreadable.map(({ id, name, reason }) => (
              <li key={id}>
                {name}: {reason === 'too-new' ? 'saved by a newer version of the app, reload to update' : 'saved data is damaged'}
              </li>
            ))}
          </ul>
        </div>
      )}

      {library.projects.length > 0 && (
        <div className="mt-5 flex gap-2">
          <label className="relative min-w-0 flex-1 sm:max-w-72">
            <span className="sr-only">Search projects</span>
            <Search size={15} aria-hidden="true" className="absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
            <input
              type="search"
              placeholder="Search projects"
              className="field pl-9"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <label className="shrink-0">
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

      {visible.length > 0 ? (
        <ul className="mt-5 grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-4">
          {visible.map((project) => (
            <ProjectCard key={project.id} project={project} />
          ))}
        </ul>
      ) : (
        <LibraryMessage query={query} onClear={() => setQuery('')} />
      )}
    </div>
  );
}

function OpenBackupButton() {
  const navigate = useNavigate();
  const picker = useRef<HTMLInputElement>(null);
  const [opening, setOpening] = useState(false);

  async function open(file: File) {
    setOpening(true);
    try {
      const project = await openBackup(file);
      await navigate(`/projects/${project.id}`);
    } catch (error) {
      notify({ tone: 'error', title: 'The backup wasn’t opened', detail: errorMessage(error) });
    } finally {
      setOpening(false);
    }
  }

  return (
    <>
      <button type="button" className={buttonClass()} disabled={opening} onClick={() => picker.current?.click()}>
        <ArchiveRestore size={16} aria-hidden="true" /> {opening ? 'Opening…' : 'Open backup'}
      </button>
      {/* No accept filter: phones often refuse to show files with an extension they don’t know. */}
      <input
        ref={picker}
        type="file"
        hidden
        data-testid="backup-picker"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void open(file);
        }}
      />
    </>
  );
}

function ProjectCard({ project }: { project: ProjectSummary }) {
  return (
    <li className="group relative rounded-lg border border-line bg-surface transition-colors hover:border-line-strong">
      <div className="grid h-36 place-items-center rounded-t-lg bg-bg text-line-strong transition-colors group-hover:text-video">
        <FrameOutline {...project.settings.canvas} size={96} />
      </div>
      <div className="flex items-start gap-1 py-2.5 pr-1.5 pl-3.5">
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-medium">
            <Link to={`/projects/${project.id}`} title={project.name} className="after:absolute after:inset-0 after:rounded-lg">
              {project.name}
            </Link>
          </h2>
          <p className="text-[13px] text-muted">{describeSettings(project.settings)}</p>
          <p className="text-[13px] text-muted">Edited {timeAgo(project.updatedAt)}</p>
        </div>
        <div className="relative">
          <ProjectMenu project={project} />
        </div>
      </div>
    </li>
  );
}

function LibraryMessage({ query, onClear }: { query: string; onClear(): void }) {
  const { status, projects, error } = useProjectStore((state) => state.library);
  if (status === 'error') {
    return (
      <StateMessage
        title="Your projects can’t be loaded"
        actions={
          <button type="button" className={buttonClass()} onClick={() => void useProjectStore.getState().loadLibrary()}>
            Try again
          </button>
        }
      >
        <p>{error}</p>
      </StateMessage>
    );
  }
  if (status !== 'ready') return <p className="py-10 text-center text-muted">Loading projects…</p>;
  if (projects.length > 0) {
    return (
      <StateMessage
        title={`No projects match “${query.trim()}”`}
        actions={
          <button type="button" className={buttonClass()} onClick={onClear}>
            Clear search
          </button>
        }
      />
    );
  }
  return (
    <StateMessage
      title="No projects yet"
      actions={
        <Link to="/projects/new" className={buttonClass()}>
          Create your first project
        </Link>
      }
    >
      <p>Projects you create are saved here, on this device.</p>
    </StateMessage>
  );
}
