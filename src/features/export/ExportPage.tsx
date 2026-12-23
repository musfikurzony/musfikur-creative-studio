import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { buttonClass } from '@/components/ui/buttonStyles';
import { hasPictures } from '@/core/timeline/picture';
import { timelineDuration } from '@/core/timeline/timeline';
import type { Project } from '@/core/project/schema';
import { workspacePath, type Workspace } from '@/features/workspaces/registry';
import { useExportStore } from '@/stores/exportStore';
import { AudioExport } from './AudioExport';
import { ExportResults } from './ExportResults';
import { VideoExport } from './VideoExport';

export function ExportPage({ workspace, project }: { workspace: Workspace; project: Project | undefined }) {
  const { name, summary, icon: Icon } = workspace;
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:py-10">
      <h1 className="font-wide flex items-center gap-3 text-2xl">
        <Icon size={24} aria-hidden="true" /> {name}
      </h1>
      <p className="mt-2 text-muted">{summary}</p>
      {project ? <ProjectExport key={project.id} project={project} /> : <NoProject />}
      <p className="mt-10 border-t border-line pt-6 text-[13px] text-muted">
        MP3 sound is made with LAME and FLAC files with libFLAC.{' '}
        <a href="/licenses.txt" target="_blank" rel="noreferrer" className="underline">
          Open-source licenses
        </a>
      </p>
    </div>
  );
}

function NoProject() {
  return (
    <div className="mt-8">
      <p className="mb-4">Open a project to export it.</p>
      <Link to="/projects" className={buttonClass('primary')}>
        See all projects
      </Link>
    </div>
  );
}

const KINDS = [
  ['video', 'Video'],
  ['audio', 'Audio'],
] as const;

function ProjectExport({ project }: { project: Project }) {
  const [kind, setKind] = useState<'video' | 'audio'>(() => (hasPictures(project) ? 'video' : 'audio'));
  const { busy, items } = useExportStore();

  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [busy]);

  if (timelineDuration(project) === 0) {
    return (
      <div className="mt-8">
        <p className="mb-4">There is nothing on the timeline yet. Add sounds, videos or images first.</p>
        <div className="flex flex-wrap gap-2">
          <Link to={workspacePath('video', project.id)} className={buttonClass('primary')}>
            Open Video Studio
          </Link>
          <Link to={workspacePath('audio', project.id)} className={buttonClass('secondary')}>
            Open Audio Studio
          </Link>
        </div>
      </div>
    );
  }
  return (
    <>
      <fieldset className="mt-8 flex gap-1 rounded-md border border-line bg-raised/50 p-1 sm:w-fit">
        <legend className="sr-only">Kind of file</legend>
        {KINDS.map(([id, label]) => (
          <label key={id} className="flex h-9 grow cursor-pointer items-center justify-center rounded-sm px-6 font-medium text-muted has-checked:bg-line has-checked:text-ink has-focus-visible:outline-2 has-focus-visible:outline-video">
            <input type="radio" name="kind" className="sr-only" checked={kind === id} onChange={() => setKind(id)} />
            {label}
          </label>
        ))}
      </fieldset>
      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        {kind === 'video' ? <VideoExport project={project} /> : <AudioExport project={project} />}
        <ExportResults items={items.filter((item) => item.projectId === project.id)} busy={busy} />
      </div>
    </>
  );
}
