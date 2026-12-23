import { useEffect } from 'react';
import { Link, useParams } from 'react-router';
import { NotFound } from '@/app/ErrorScreens';
import { buttonClass } from '@/components/ui/buttonStyles';
import { StateMessage } from '@/components/ui/StateMessage';
import { AiPage } from '@/features/ai/AiPage';
import { ExportPage } from '@/features/export/ExportPage';
import { MediaLibraryPage } from '@/features/media/MediaLibraryPage';
import { useProjectStore } from '@/stores/projectStore';
import { useUiStore } from '@/stores/uiStore';
import { EditorLayout } from './EditorLayout';
import { findWorkspace } from './registry';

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
        <AiPage workspace={workspace} project={project} />
      )}
    </>
  );
}
