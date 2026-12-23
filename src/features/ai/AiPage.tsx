import { ChevronDown } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { buttonClass } from '@/components/ui/buttonStyles';
import { cx } from '@/components/ui/cx';
import type { Project } from '@/core/project/schema';
import { formatBytes } from '@/features/media/formatMedia';
import { PlannedFeatures } from '@/features/workspaces/PlannedFeatures';
import type { Workspace } from '@/features/workspaces/registry';
import { isStored, modelBytes, removeModels, type ModelId } from '@/services/ai/modelFiles';
import { useAiStore } from '@/stores/aiStore';
import { HELPER_GROUPS, HELPERS, type Helper } from './helpers';

const MODELS: ModelId[] = ['whisper-base', 'modnet'];

export function AiPage({ workspace, project }: { workspace: Workspace; project: Project | undefined }) {
  const { name, summary, icon: Icon, planned } = workspace;
  const work = useAiStore((state) => state.work);
  const [open, setOpen] = useState(() => (work && work.projectId === project?.id ? work.helper : undefined));
  const [stored, setStored] = useState<ReadonlySet<ModelId>>(new Set());

  useEffect(() => {
    let active = true;
    if (!work) void Promise.all(MODELS.map(async (id) => ((await isStored(id)) ? [id] : []))).then((ids) => active && setStored(new Set(ids.flat())));
    return () => void (active = false);
  }, [work]);

  useEffect(() => {
    if (!work) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [work]);

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:py-10">
      <h1 className="font-wide flex items-center gap-3 text-2xl">
        <Icon size={24} aria-hidden="true" /> {name}
      </h1>
      <p className="mt-2 text-muted">{summary}</p>
      {!project && (
        <p className="mt-6">
          <Link to="/projects" className={buttonClass('primary')}>
            Open a project to use them
          </Link>
        </p>
      )}
      {HELPER_GROUPS.map(([group, GroupIcon]) => (
        <section key={group} aria-label={group} className="mt-8">
          <h2 className="mb-2 flex items-center gap-2 text-base font-semibold">
            <GroupIcon size={16} aria-hidden="true" className="text-muted" /> {group}
          </h2>
          <div className="divide-y divide-line rounded-md border border-line bg-surface">
            {HELPERS.filter((helper) => helper.group === group).map((helper) => (
              <HelperRow
                key={helper.id}
                helper={helper}
                project={project}
                open={open === helper.id}
                onToggle={() => setOpen(open === helper.id ? undefined : helper.id)}
                needsDownload={helper.model !== undefined && !stored.has(helper.model)}
              />
            ))}
          </div>
        </section>
      ))}
      <section aria-label="About these helpers" className="mt-8 border-t border-line pt-6 text-[13px] text-muted">
        <p>Your files stay on this device. Two free models are downloaded from this site when a helper first needs them: Whisper by OpenAI for speech and MODNet for people.</p>
        {stored.size > 0 && (
          <button
            type="button"
            disabled={Boolean(work)}
            className={buttonClass('ghost', 'md', '-ml-3.5 mt-2')}
            onClick={() => void removeModels().then(() => setStored(new Set()))}
          >
            Remove downloaded models ({formatBytes([...stored].reduce((sum, id) => sum + modelBytes(id), 0))})
          </button>
        )}
      </section>
      <section aria-label="Planned" className="mt-6 grid gap-6 border-t border-line pt-6 sm:grid-cols-2">
        <PlannedFeatures groups={planned} />
      </section>
    </div>
  );
}

interface RowProps {
  helper: Helper;
  project: Project | undefined;
  open: boolean;
  onToggle(): void;
  needsDownload: boolean;
}

function HelperRow({ helper, project, open, onToggle, needsDownload }: RowProps) {
  const { id, name, hint, icon: Icon, model, Form } = helper;
  const { work, outcome, cancel } = useAiStore();
  const working = work?.helper === id && work.projectId === project?.id ? work : undefined;
  const result = outcome?.helper === id && outcome.projectId === project?.id ? outcome : undefined;
  return (
    <div>
      <h3>
        <button
          type="button"
          disabled={!project}
          aria-expanded={open}
          aria-controls={`helper-${id}`}
          className="flex w-full items-center gap-3 px-4 py-3 text-left enabled:hover:bg-raised disabled:opacity-60"
          onClick={onToggle}
        >
          <Icon size={18} aria-hidden="true" className="shrink-0 text-visual" />
          <span className="min-w-0 grow">
            <span className="block font-medium">{name}</span>
            <span className="block text-[13px] text-muted">{working ? `${working.stage}…` : hint}</span>
          </span>
          <ChevronDown size={16} aria-hidden="true" className={cx('shrink-0 text-muted transition-transform', open && 'rotate-180')} />
        </button>
      </h3>
      {open && project && (
        <div id={`helper-${id}`} role="region" aria-label={name} className="grid gap-4 border-t border-line px-4 py-4">
          {working && (
            <div>
              <p role="status" className="mb-2 tabular-nums">
                {working.stage}
                {working.fraction !== undefined && ` ${Math.round(working.fraction * 100)}%`}
              </p>
              <progress aria-label={name} className="h-1.5 w-full" max={1} {...(working.fraction !== undefined && { value: working.fraction })} />
              <p className="mt-2 text-[13px] text-muted">You can go on in another workspace meanwhile.</p>
              <button type="button" className={buttonClass('secondary', 'md', 'mt-3')} onClick={cancel}>
                Stop
              </button>
            </div>
          )}
          {/* Stays while it works, so that the choices are still there afterwards. */}
          <div hidden={Boolean(working)} className={working ? undefined : 'grid gap-4'}>
            {work && <p className="text-[13px] text-muted">Another helper is still at work. This one can start after it.</p>}
            <fieldset disabled={Boolean(work)} className="contents">
              <Form key={project.id} project={project} id={id} />
            </fieldset>
            {model && needsDownload && <p className="text-[13px] text-muted">Downloads {formatBytes(modelBytes(model))} the first time.</p>}
          </div>
          {result && (
            <p role={result.failed ? 'alert' : 'status'} className={cx('rounded-sm border px-3 py-2', result.failed ? 'border-danger/60 text-danger' : 'border-audio/50')}>
              {result.text}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
