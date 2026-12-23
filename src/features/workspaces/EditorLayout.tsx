import { PanelBottom, PanelLeft, PanelRight, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode, type RefObject } from 'react';
import {
  Group,
  Panel,
  Separator,
  useDefaultLayout,
  usePanelRef,
  type PanelImperativeHandle,
} from 'react-resizable-panels';
import { buttonClass } from '@/components/ui/buttonStyles';
import { Tip } from '@/components/ui/Tip';
import type { Project } from '@/core/project/schema';
import { PlannedFeatures } from './PlannedFeatures';
import { ProjectProperties } from './ProjectProperties';
import type { Workspace } from './registry';
import { useMediaQuery } from './useMediaQuery';

interface Props {
  workspace: Workspace;
  project: Project | undefined;
}

/** Tools, preview, properties and timeline. Resizable on large screens, stacked on small ones. */
export function EditorLayout(props: Props) {
  return useMediaQuery('(min-width: 1024px)') ? <DesktopEditor {...props} /> : <StackedEditor {...props} />;
}

function DesktopEditor({ workspace, project }: Props) {
  const left = usePanelRef();
  const right = usePanelRef();
  const bottom = usePanelRef();
  const [collapsed, setCollapsed] = useState({ left: false, right: false, bottom: false });
  const rows = useDefaultLayout({ id: 'mcs-editor-rows' });
  const columns = useDefaultLayout({ id: 'mcs-editor-columns' });

  const track = (side: keyof typeof collapsed, panel: RefObject<PanelImperativeHandle | null>) => () => {
    const isCollapsed = panel.current?.isCollapsed() ?? false;
    setCollapsed((state) => (state[side] === isCollapsed ? state : { ...state, [side]: isCollapsed }));
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-10 shrink-0 items-center gap-1 border-b border-line px-3">
        <h1 className="mr-auto font-semibold">{workspace.name}</h1>
        <PanelToggle label="Tools panel" icon={PanelLeft} panel={left} collapsed={collapsed.left} />
        <PanelToggle label="Timeline panel" icon={PanelBottom} panel={bottom} collapsed={collapsed.bottom} />
        <PanelToggle label="Properties panel" icon={PanelRight} panel={right} collapsed={collapsed.right} />
      </div>
      <Group
        orientation="vertical"
        className="min-h-0 flex-1"
        defaultLayout={rows.defaultLayout}
        onLayoutChanged={rows.onLayoutChanged}
      >
        <Panel id="main" minSize={200}>
          <Group
            orientation="horizontal"
            className="h-full"
            defaultLayout={columns.defaultLayout}
            onLayoutChanged={columns.onLayoutChanged}
          >
            <Panel
              id="tools"
              panelRef={left}
              onResize={track('left', left)}
              collapsible
              defaultSize={270}
              minSize={200}
              maxSize={420}
              groupResizeBehavior="preserve-pixel-size"
            >
              <PanelBody title="Tools">
                <Planned workspace={workspace} />
              </PanelBody>
            </Panel>
            <Divider orientation="vertical" label="Resize tools panel" />
            <Panel id="stage" minSize={320}>
              <Stage workspace={workspace} project={project} />
            </Panel>
            <Divider orientation="vertical" label="Resize properties panel" />
            <Panel
              id="properties"
              panelRef={right}
              onResize={track('right', right)}
              collapsible
              defaultSize={290}
              minSize={250}
              maxSize={420}
              groupResizeBehavior="preserve-pixel-size"
            >
              <PanelBody title="Project settings">
                <ProjectProperties key={project?.id} project={project} />
              </PanelBody>
            </Panel>
          </Group>
        </Panel>
        <Divider orientation="horizontal" label="Resize timeline panel" />
        <Panel
          id="timeline"
          panelRef={bottom}
          onResize={track('bottom', bottom)}
          collapsible
          defaultSize="26%"
          minSize={110}
          maxSize="60%"
        >
          <PanelBody title="Timeline">
            <TimelineNote />
          </PanelBody>
        </Panel>
      </Group>
    </div>
  );
}

function StackedEditor({ workspace, project }: Props) {
  return (
    <div>
      <h1 className="px-4 pt-4 text-lg font-semibold">{workspace.name}</h1>
      <div className="mt-3 h-[46vh] min-h-64">
        <Stage workspace={workspace} project={project} />
      </div>
      <div className="grid gap-8 p-4 sm:grid-cols-2">
        <section>
          <h2 className="mb-3 font-semibold">Project settings</h2>
          <ProjectProperties key={project?.id} project={project} />
        </section>
        <section>
          <h2 className="mb-2 font-semibold">Timeline</h2>
          <TimelineNote />
        </section>
        <section className="sm:col-span-2">
          <h2 className="mb-3 font-semibold">Tools</h2>
          <Planned workspace={workspace} />
        </section>
      </div>
    </div>
  );
}

function Planned({ workspace }: { workspace: Workspace }) {
  return (
    <>
      <p className="mb-4 text-muted">These tools aren’t built yet.</p>
      <div className="grid gap-6">
        <PlannedFeatures groups={workspace.planned} />
      </div>
    </>
  );
}

const TimelineNote = () => (
  <p className="text-muted">
    Clips and tracks will sit here. The timeline starts with audio in Phase 3 and gains video in Phase 8.
  </p>
);

/** The project's real canvas shape, scaled to fit. */
function Stage({ workspace, project }: Props) {
  const { width, height } = project?.settings.canvas ?? { width: 1920, height: 1080 };
  const firstPhase = Math.min(...workspace.planned.map((group) => group.phase));
  return (
    <div className="grid h-full place-items-center overflow-hidden bg-[#141516] p-5 [container-type:size]">
      <div
        data-testid="canvas-frame"
        className="grid place-items-center border border-line bg-black p-4 text-center text-muted"
        style={{ aspectRatio: `${width} / ${height}`, width: `min(100cqw, 100cqh * ${width / height})` }}
      >
        <div className="max-w-56 text-[13px]">
          <p className="text-ink tabular-nums">{project ? `${width} × ${height}` : 'No project open'}</p>
          <p className="mt-1">Preview arrives in Phase {firstPhase}</p>
        </div>
      </div>
    </div>
  );
}

function PanelBody({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="h-full overflow-y-auto bg-surface">
      <h2 className="sticky top-0 bg-surface px-4 pt-3 pb-2 font-semibold">{title}</h2>
      <div className="px-4 pb-5">{children}</div>
    </section>
  );
}

function Divider({ orientation, label }: { orientation: 'horizontal' | 'vertical'; label: string }) {
  return (
    <Separator
      aria-label={label}
      className={`bg-line transition-colors data-[separator=active]:bg-video data-[separator=hover]:bg-video ${
        orientation === 'vertical' ? 'w-px' : 'h-px'
      }`}
    />
  );
}

interface PanelToggleProps {
  label: string;
  icon: LucideIcon;
  panel: RefObject<PanelImperativeHandle | null>;
  collapsed: boolean;
}

function PanelToggle({ label, icon: Icon, panel, collapsed }: PanelToggleProps) {
  return (
    <Tip label={`${collapsed ? 'Show' : 'Hide'} ${label.toLowerCase()}`}>
      <button
        type="button"
        aria-label={label}
        aria-pressed={!collapsed}
        className={buttonClass('ghost', 'icon', collapsed ? 'opacity-60' : 'text-ink')}
        onClick={() => (collapsed ? panel.current?.expand() : panel.current?.collapse())}
      >
        <Icon size={17} aria-hidden="true" />
      </button>
    </Tip>
  );
}
