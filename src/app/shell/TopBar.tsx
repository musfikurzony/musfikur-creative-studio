import { LayoutGrid } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { buttonClass } from '@/components/ui/buttonStyles';
import { Logo } from '@/components/ui/Logo';
import { Tip } from '@/components/ui/Tip';
import { UndoButtons } from '@/features/timeline/UndoButtons';
import { useProjectStore } from '@/stores/projectStore';
import { CloudButton } from './CloudButton';
import { ProjectTitle } from './ProjectTitle';
import { DesktopWorkspaceNav } from './WorkspaceNav';

export function TopBar() {
  const { projectId } = useParams();
  const current = useProjectStore((state) => state.current);

  return (
    <header className="flex h-13 shrink-0 items-center gap-1.5 border-b border-line bg-surface px-2 sm:px-3">
      <Link
        to="/"
        aria-label="Musfikur Creative Studio, dashboard"
        className="flex h-9 shrink-0 items-center gap-2.5 rounded-md px-1.5 hover:bg-raised pointer-coarse:h-11"
      >
        <Logo className="size-7" />
        <span className={projectId ? 'font-wide hidden 2xl:inline' : 'font-wide'}>Musfikur Creative Studio</span>
      </Link>
      <Tip label="All projects">
        <Link to="/projects" aria-label="All projects" className={buttonClass('ghost', 'icon')}>
          <LayoutGrid size={17} aria-hidden="true" />
        </Link>
      </Tip>
      {current.status === 'ready' && (
        <>
          <ProjectTitle key={current.id} project={current.project} />
          <UndoButtons />
        </>
      )}
      <div className="ml-auto flex items-center gap-1.5">
        {/* A phone has no room for it beside the project's name. */}
        <CloudButton {...(projectId ? { className: 'max-sm:hidden' } : {})} />
        <DesktopWorkspaceNav />
      </div>
    </header>
  );
}
