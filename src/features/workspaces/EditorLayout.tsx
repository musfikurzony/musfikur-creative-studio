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
import { Link } from 'react-router';
import { buttonClass } from '@/components/ui/buttonStyles';
import { cx } from '@/components/ui/cx';
import { StateMessage } from '@/components/ui/StateMessage';
import { Tip } from '@/components/ui/Tip';
import type { Project } from '@/core/project/schema';
import { EffectsPanel } from '@/features/effects/EffectsPanel';
import { Preview } from '@/features/preview/Preview';
import { importMedia } from '@/features/media/importMedia';
import { useFileDrop } from '@/features/media/useFileDrop';
import { RecordPanel } from '@/features/recording/RecordPanel';
import { TextTools } from '@/features/text/TextTools';
import { dropFiles } from '@/features/timeline/addFiles';
import { DuckPanel } from '@/features/timeline/DuckPanel';
import { ClipProperties } from '@/features/timeline/ClipProperties';
import { EditTools } from '@/features/timeline/EditTools';
import { ProjectMedia } from '@/features/timeline/ProjectMedia';
import { Timeline } from '@/features/timeline/Timeline';
import { PlannedFeatures } from './PlannedFeatures';
import { useEditorStore } from '@/stores/editorStore';
import { SceneFiles } from '@/features/visualizer/SceneFiles';
import { VisualGallery } from '@/features/visualizer/VisualGallery';
import { ProjectProperties } from './ProjectProperties';
import type { Workspace } from './registry';
import { useMediaQuery } from './useMediaQuery';

interface Props {
  workspace: Workspace;
  project: Project | undefined;
}

/** Whether the workspace is about what is seen. */
const hasPicture = ({ id }: Workspace) => id === 'video' || id === 'visualizer';

/** Tools, stage, properties and timeline. Resizable on large screens, stacked on small ones. */
export function EditorLayout(props: Props) {
  const { workspace, project } = props;
  const isLarge = useMediaQuery('(min-width: 1024px)');
  // The timeline takes files itself. Those dropped on the list of files stay there, and all others go to the end.
  const { dropProps } = useFileDrop((files, event) => {
    if (!project) return;
    if ((event.target as HTMLElement).closest('[data-tools]')) void importMedia(files, project.id);
    else void dropFiles(project.id, files, undefined, workspace.id === 'audio');
  });
  return (
    <div className="h-full" {...dropProps}>
      {isLarge ? <DesktopEditor {...props} /> : <StackedEditor {...props} />}
    </div>
  );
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

  // Sound has no picture to preview, so in Audio Studio the timeline is the stage.
  const timelineIsStage = workspace.id === 'audio';
  const upper = (
    <Group
      orientation="horizontal"
      className="h-full min-h-0 flex-1"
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
          <Tools workspace={workspace} project={project} />
        </PanelBody>
      </Panel>
      <Divider orientation="vertical" label="Resize tools panel" />
      <Panel id="stage" minSize={320}>
        {timelineIsStage ? (
          <TimelineArea workspace={workspace} project={project} />
        ) : (
          <Stage workspace={workspace} project={project} />
        )}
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
        <section aria-label="Properties" className="h-full overflow-y-auto bg-surface px-4 pt-3 pb-5">
          <Properties project={project} withEffects={timelineIsStage} />
        </section>
      </Panel>
    </Group>
  );

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-10 shrink-0 items-center gap-1 border-b border-line px-3">
        <h1 className="mr-auto font-semibold">{workspace.name}</h1>
        <PanelToggle label="Tools panel" icon={PanelLeft} panel={left} collapsed={collapsed.left} />
        {!timelineIsStage && (
          <PanelToggle label="Timeline panel" icon={PanelBottom} panel={bottom} collapsed={collapsed.bottom} />
        )}
        <PanelToggle label="Properties panel" icon={PanelRight} panel={right} collapsed={collapsed.right} />
      </div>
      {timelineIsStage ? (
        upper
      ) : (
        <Group
          orientation="vertical"
          className="min-h-0 flex-1"
          defaultLayout={rows.defaultLayout}
          onLayoutChanged={rows.onLayoutChanged}
        >
          <Panel id="main" minSize={200}>
            {upper}
          </Panel>
          <Divider orientation="horizontal" label="Resize timeline panel" />
          <Panel
            id="timeline"
            panelRef={bottom}
            onResize={track('bottom', bottom)}
            collapsible
            defaultSize="42%"
            minSize={110}
            maxSize="65%"
          >
            <TimelineArea workspace={workspace} project={project} />
          </Panel>
        </Group>
      )}
    </div>
  );
}

function StackedEditor({ workspace, project }: Props) {
  const isAudio = workspace.id === 'audio';
  return (
    <div>
      <h1 className="px-4 py-3 text-lg font-semibold">{workspace.name}</h1>
      {!isAudio && (
        <div className={hasPicture(workspace) ? 'h-[34svh] min-h-52' : 'h-[40vh] min-h-56'}>
          <Stage workspace={workspace} project={project} />
        </div>
      )}
      <div className={cx('border-y border-line', hasPicture(workspace) ? 'h-[46svh] min-h-80' : 'h-[68svh] min-h-100')}>
        <TimelineArea workspace={workspace} project={project} />
      </div>
      <div className="grid gap-8 p-4 sm:grid-cols-2">
        <section data-tools className="min-w-0">
          <h2 className="mb-3 font-semibold">Tools</h2>
          <Tools workspace={workspace} project={project} />
        </section>
        <section aria-label="Properties" className="max-sm:order-first">
          <Properties project={project} withEffects={isAudio} />
        </section>
      </div>
    </div>
  );
}

/** The selected clip, if any, and the project's settings. */
function Properties({ project, withEffects }: { project: Project | undefined; withEffects: boolean }) {
  const clipId = useEditorStore((state) => state.clipId);
  const clip = project?.clips.find((c) => c.id === clipId);
  return (
    <>
      {project && clip && (
        <div className="mb-5 border-b border-line pb-5">
          <h2 className="mb-3 font-semibold">Clip</h2>
          <ClipProperties key={clip.id} project={project} clip={clip} />
        </div>
      )}
      {project && withEffects && <EffectsPanel project={project} />}
      <h2 className="mb-3 font-semibold">Project settings</h2>
      <ProjectProperties key={project?.id} project={project} />
    </>
  );
}

function Tools({ workspace, project }: Props) {
  const isAudio = workspace.id === 'audio';
  const isVisualizer = workspace.id === 'visualizer';
  const hasTools = isAudio || hasPicture(workspace);
  return (
    <>
      {hasTools && project && (
        <>
          <ProjectMedia project={project} soundOnly={isAudio} />
          {isVisualizer && <VisualGallery project={project} />}
          {isVisualizer && <SceneFiles project={project} />}
          {!isAudio && <TextTools project={project} />}
          {!isVisualizer && <RecordPanel projectId={project.id} voiceover={!isAudio} />}
          {!isVisualizer && <DuckPanel project={project} />}
          <EditTools project={project} forVideo={!isAudio} />
        </>
      )}
      {workspace.planned.length > 0 && (
        <>
          <p className={cx('mb-4 text-muted', hasTools && project && 'mt-6 border-t border-line pt-4')}>These tools aren’t built yet.</p>
          <div className="grid gap-6">
            <PlannedFeatures groups={workspace.planned} />
          </div>
        </>
      )}
    </>
  );
}

function TimelineArea({ workspace, project }: Props) {
  if (!project) {
    return (
      <div className="grid h-full place-items-center overflow-y-auto bg-surface">
        <StateMessage
          title="No project open"
          actions={
            <>
              <Link to="/projects/new" className={buttonClass('primary')}>
                New project
              </Link>
              <Link to="/projects" className={buttonClass()}>
                Open project
              </Link>
            </>
          }
        >
          <p>The timeline belongs to a project.</p>
        </StateMessage>
      </div>
    );
  }
  return (
    <Timeline
      key={project.id}
      project={project}
      soundOnly={workspace.id === 'audio'}
      empty={
        workspace.id === 'video' ? (
          <StateMessage title="Nothing on the timeline yet">
            <p>Drop videos, images or audio here, straight from your computer. You can also import them under Tools and press + next to a file.</p>
          </StateMessage>
        ) : workspace.id === 'audio' ? (
          <StateMessage title="Nothing on the timeline yet">
            <p>Drop audio here, straight from your computer. You can also import it under Tools and press + next to a file.</p>
          </StateMessage>
        ) : (
          <StateMessage title="Nothing on the timeline yet">
            <p>Drop a song here, or import it under Tools and press + next to it. Then choose a design.</p>
          </StateMessage>
        )
      }
    />
  );
}

/** The project's real canvas shape, scaled to fit. */
function Stage({ workspace, project }: Props) {
  if (hasPicture(workspace) && project) return <Preview key={project.id} project={project} />;
  const { width, height } = project?.settings.canvas ?? { width: 1920, height: 1080 };
  return (
    <div className="grid h-full place-items-center overflow-hidden bg-[#141516] p-5 [container-type:size]">
      <div
        data-testid="canvas-frame"
        className="grid place-items-center border border-line bg-black p-4 text-center text-muted"
        style={{ aspectRatio: `${width} / ${height}`, width: `min(100cqw, 100cqh * ${width / height})` }}
      >
        <div className="max-w-56 text-[13px]">
          <p className="text-ink tabular-nums">{project ? `${width} × ${height}` : 'No project open'}</p>
        </div>
      </div>
    </div>
  );
}

function PanelBody({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section data-tools className="h-full overflow-y-auto bg-surface">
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
