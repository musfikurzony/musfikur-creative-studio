import { Check, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { buttonClass } from '@/components/ui/buttonStyles';
import { detectCapabilities } from '@/core/capabilities/detect';
import { CANVAS_PRESETS } from '@/core/project/presets';
import { describeSettings, timeAgo } from '@/features/projects/format';
import { FrameOutline } from '@/features/projects/FrameOutline';
import { ProjectMenu } from '@/features/projects/ProjectMenu';
import { availability, WORKSPACES, workspacePath } from '@/features/workspaces/registry';
import { useProjectStore } from '@/stores/projectStore';

const RECENT_COUNT = 5;

export function DashboardPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:py-10">
      <title>Musfikur Creative Studio</title>
      <h1 className="font-wide text-[clamp(1.75rem,4vw,2.5rem)] leading-tight">Create. Edit. Visualize.</h1>
      <p className="mt-2 max-w-[62ch] text-muted">
        Collect your media, then cut, arrange and fade audio on a timeline. Video tools arrive in later releases, and each workspace
        shows what’s planned.
      </p>
      <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-12">
        <div className="grid min-w-0 content-start gap-10">
          <FormatPicker />
          <RecentProjects />
        </div>
        <div className="grid min-w-0 content-start gap-10">
          <WorkspaceList />
          <BrowserSupport />
        </div>
      </div>
    </div>
  );
}

function FormatPicker() {
  return (
    <section aria-labelledby="start-heading">
      <h2 id="start-heading" className="text-base font-semibold">
        Start a project
      </h2>
      <ul className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-5">
        {CANVAS_PRESETS.map(({ id, label, ratio, use, width, height }) => (
          <li key={id} className="bg-surface last:max-sm:col-span-2">
            <Link
              to={`/projects/new?format=${id}`}
              className="group flex h-full flex-col px-3 pt-5 pb-3.5 -outline-offset-2 transition-colors hover:bg-raised"
            >
              <span className="flex h-21 items-end justify-center text-line-strong transition-colors group-hover:text-video">
                <FrameOutline width={width} height={height} size={84} />
              </span>
              <span className="mt-4 font-medium">{label}</span>
              <span className="text-[13px] text-muted tabular-nums">
                {ratio}, {width} × {height}
              </span>
              <span className="text-[13px] text-muted">{use}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function RecentProjects() {
  const { status, projects, error } = useProjectStore((state) => state.library);
  const recent = [...projects].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, RECENT_COUNT);

  return (
    <section aria-labelledby="recent-heading">
      <div className="flex items-baseline justify-between">
        <h2 id="recent-heading" className="text-base font-semibold">
          Recent projects
        </h2>
        {projects.length > 0 && (
          <Link to="/projects" className="text-video underline-offset-4 hover:underline">
            All projects ({projects.length})
          </Link>
        )}
      </div>
      {recent.length > 0 ? (
        <ul className="mt-2 divide-y divide-line border-y border-line">
          {recent.map((project) => (
            <li key={project.id} className="group relative flex items-center gap-4 py-2 pl-1 hover:bg-surface">
              <span className="grid size-10 shrink-0 place-items-center text-line-strong transition-colors group-hover:text-video">
                <FrameOutline {...project.settings.canvas} size={36} />
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="truncate font-medium">
                  <Link to={`/projects/${project.id}`} className="after:absolute after:inset-0">
                    {project.name}
                  </Link>
                </h3>
                <p className="truncate text-[13px] text-muted">{describeSettings(project.settings)}</p>
              </div>
              <span className="hidden shrink-0 text-[13px] text-muted sm:block">{timeAgo(project.updatedAt)}</span>
              <div className="relative">
                <ProjectMenu project={project} />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-3 text-muted">
          {status === 'error' ? (
            <div role="alert">
              <p className="text-danger">{error}</p>
              <button
                type="button"
                className={buttonClass('secondary', 'md', 'mt-3')}
                onClick={() => void useProjectStore.getState().loadLibrary()}
              >
                Try again
              </button>
            </div>
          ) : (
            <p>{status === 'ready' ? 'Nothing here yet. Pick a format above to make your first project.' : 'Loading projects…'}</p>
          )}
        </div>
      )}
    </section>
  );
}

function WorkspaceList() {
  return (
    <section aria-labelledby="workspaces-heading">
      <h2 id="workspaces-heading" className="text-base font-semibold">
        Workspaces
      </h2>
      <ul className="mt-2 -ml-2">
        {WORKSPACES.map((workspace) => {
          const { id, name, icon: Icon, accent, summary } = workspace;
          return (
            <li key={id}>
              <Link to={workspacePath(id)} className="flex gap-3 rounded-md p-2 hover:bg-surface">
                <Icon size={18} aria-hidden="true" className="mt-0.5 shrink-0" style={{ color: accent }} />
                <span>
                  <span className="font-medium">{name}</span>
                  <span className="block text-[13px] text-muted">{summary}</span>
                  <span className="block text-[13px] text-muted">{availability(workspace)}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function BrowserSupport() {
  const [capabilities] = useState(detectCapabilities);
  const missing = capabilities.filter((c) => !c.supported);
  return (
    <section aria-labelledby="browser-heading">
      <h2 id="browser-heading" className="text-base font-semibold">
        Your browser
      </h2>
      <p className="mt-1 text-[13px] text-muted">
        {missing.length === 0
          ? 'Has every feature the planned editing tools rely on.'
          : `Is missing ${missing.length} of the ${capabilities.length} features the planned tools rely on. A current version of Chrome or Edge supports the most.`}
      </p>
      <details className="mt-2 text-[13px]" open={missing.length > 0}>
        <summary className="cursor-pointer text-muted hover:text-ink">Feature check</summary>
        <ul className="mt-2 grid grid-cols-1 gap-1.5">
          {capabilities.map(({ label, neededFor, supported }) => (
            <li key={label} className="flex items-center gap-2">
              {supported ? (
                <Check size={14} aria-hidden="true" className="shrink-0 text-audio" />
              ) : (
                <X size={14} aria-hidden="true" className="shrink-0 text-danger" />
              )}
              <span>
                {label}
                <span className="sr-only">{supported ? ', available' : ', missing'}</span>
              </span>
              <span className="ml-auto text-right text-muted">{neededFor}</span>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
