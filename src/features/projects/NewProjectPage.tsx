import { useState, type SubmitEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { buttonClass } from '@/components/ui/buttonStyles';
import { cx } from '@/components/ui/cx';
import { Field } from '@/components/ui/Field';
import { uniqueName } from '@/core/project/createProject';
import { CANVAS_PRESETS, defaultSettings } from '@/core/project/presets';
import { MAX_NAME_LENGTH, projectNameSchema } from '@/core/project/schema';
import { WORKSPACES, workspacePath, type WorkspaceId } from '@/features/workspaces/registry';
import { errorMessage } from '@/stores/errorMessage';
import { useProjectStore } from '@/stores/projectStore';
import { FrameOutline } from './FrameOutline';
import { ProjectSettingsFields } from './ProjectSettingsFields';

const STARTING_POINTS = WORKSPACES.filter((workspace) => workspace.layout === 'editor');

export function NewProjectPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const projects = useProjectStore((state) => state.library.projects);

  // Until the user types, the suggestion follows the library as it loads.
  const [typedName, setTypedName] = useState<string>();
  const name = typedName ?? uniqueName('Untitled project', projects.map((p) => p.name));
  const [settings, setSettings] = useState(() =>
    defaultSettings(CANVAS_PRESETS.find((preset) => preset.id === searchParams.get('format'))),
  );
  const [startIn, setStartIn] = useState<WorkspaceId>('video');
  const [nameError, setNameError] = useState<string>();
  const [saveError, setSaveError] = useState<string>();
  const [saving, setSaving] = useState(false);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    if (!projectNameSchema.safeParse(name).success) {
      setNameError('Give the project a name.');
      return;
    }
    setSaving(true);
    setSaveError(undefined);
    try {
      const project = await useProjectStore.getState().createProject(name, settings);
      await navigate(workspacePath(startIn, project.id));
    } catch (error) {
      setSaveError(errorMessage(error));
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto grid max-w-4xl gap-8 px-4 py-8 sm:px-6 md:grid-cols-[1fr_300px] md:gap-12 md:py-12">
      <title>New project · Musfikur Creative Studio</title>
      <form noValidate onSubmit={(event) => void submit(event)} className="order-2 grid gap-5 md:order-1">
        <h1 className="font-wide text-2xl">New project</h1>
        <Field label="Name" error={nameError}>
          {(props) => (
            <input
              {...props}
              className="field"
              maxLength={MAX_NAME_LENGTH}
              autoComplete="off"
              value={name}
              onFocus={(event) => event.target.select()}
              onChange={(event) => {
                setTypedName(event.target.value);
                setNameError(undefined);
              }}
            />
          )}
        </Field>
        <ProjectSettingsFields settings={settings} onChange={setSettings} />
        <fieldset>
          <legend className="mb-1.5 text-[13px] text-muted">Start in</legend>
          <div className="grid grid-cols-3 gap-2">
            {STARTING_POINTS.map(({ id, shortName, icon: Icon, accent }) => (
              <label
                key={id}
                className={cx(
                  'flex h-11 cursor-pointer items-center justify-center gap-2 rounded-md border has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-video',
                  startIn === id ? 'border-ink bg-raised' : 'border-line-strong/60 text-muted hover:text-ink',
                )}
              >
                <input
                  type="radio"
                  name="start-in"
                  className="sr-only"
                  checked={startIn === id}
                  onChange={() => setStartIn(id)}
                />
                <Icon size={16} aria-hidden="true" style={{ color: accent }} />
                {shortName}
              </label>
            ))}
          </div>
        </fieldset>
        {saveError && (
          <p role="alert" className="rounded-md border border-danger/60 px-3 py-2 text-danger">
            The project wasn’t created. {saveError}
          </p>
        )}
        <div className="flex gap-2 pt-1">
          <button type="submit" className={buttonClass('primary')} disabled={saving}>
            {saving ? 'Creating…' : 'Create project'}
          </button>
          <Link to="/projects" className={buttonClass('ghost')}>
            Cancel
          </Link>
        </div>
        <p className="text-[13px] text-muted">Projects are saved in this browser, on this device. No account needed.</p>
      </form>
      <aside
        aria-hidden="true"
        className="order-1 hidden flex-col items-center justify-center gap-4 rounded-lg bg-surface p-6 text-video md:order-2 md:flex"
      >
        <FrameOutline {...settings.canvas} size={210} />
        <span className="text-ink tabular-nums">
          {settings.canvas.width} × {settings.canvas.height}
        </span>
      </aside>
    </div>
  );
}
