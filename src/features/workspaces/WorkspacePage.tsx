import { useEffect } from 'react';
import { Link, useParams } from 'react-router';
import { NotFound } from '@/app/ErrorScreens';
import { buttonClass } from '@/components/ui/buttonStyles';
import { StateMessage } from '@/components/ui/StateMessage';
import { ExportPage } from '@/features/export/ExportPage';
import { MediaLibraryPage } from '@/features/media/MediaLibraryPage';
import { useProjectStore } from '@/stores/projectStore';
import { useUiStore } from '@/stores/uiStore';
import { EditorLayout } from './EditorLayout';
import { PlannedFeatures } from './PlannedFeatures';
import { findWorkspace, type Workspace } from './registry';

export function WorkspacePage() {
  const { projectId, workspaceId } = useParams();
  const workspace = findWorkspace(workspaceId);
  const current = useProjectStore((state) => state.current);
  const project = current.status === 'ready' && current.id === projectId ? current.project : undefined;
  const openId = project?.id;
  const validId = workspace?.id;

  useEffect(() => {
    if (openId && validId) useUiStore.getState().rememberWorkspace(openId, validId);
  }, [openId, validId]);

  if (!workspace) return <NotFound />;

  if (projectId && !project) {
    if (current.status === 'missing' || current.status === 'error') {
      return (
        <StateMessage
          title={current.status === 'missing' ? 'Project not found' : 'This project can’t be opened'}
          actions={
            <Link to="/projects" className={buttonClass('primary')}>
              See all projects
            </Link>
          }
        >
          <title>Project not found · Musfikur Creative Studio</title>
          <p>
            {current.status === 'error'
              ? current.error
              : 'It may have been deleted, or created in a different browser or device.'}
          </p>
        </StateMessage>
      );
    }
    return <p className="py-10 text-center text-muted">Opening project…</p>;
  }

  return (
    <>
      <title>{`${project ? `${project.name} · ` : ''}${workspace.name} · Musfikur Creative Studio`}</title>
      {workspace.id === 'media' ? (
        <MediaLibraryPage project={project} />
      ) : workspace.layout === 'editor' ? (
        <EditorLayout workspace={workspace} project={project} />
      ) : workspace.id === 'export' ? (
        <ExportPage workspace={workspace} project={project} />
      ) : (
        <PlannedPage workspace={workspace} />
      )}
    </>
  );
}

function PlannedPage({ workspace }: { workspace: Workspace }) {
  const { name, summary, icon: Icon, planned } = workspace;
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:py-12">
      <h1 className="font-wide flex items-center gap-3 text-2xl">
        <Icon size={24} aria-hidden="true" /> {name}
      </h1>
      <p className="mt-2 text-muted">{summary}</p>
      <h2 className="mt-8 border-t border-line pt-6 text-base font-semibold">Not built yet. Here’s what’s planned.</h2>
      <div className="mt-5 grid gap-x-10 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
        <PlannedFeatures groups={planned} />
      </div>
    </div>
  );
}
