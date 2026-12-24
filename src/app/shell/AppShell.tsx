import { Tooltip } from 'radix-ui';
import { useEffect, useRef } from 'react';
import { Outlet, useLocation, useNavigation, useParams } from 'react-router';
import { useProjectStore } from '@/stores/projectStore';
import { Credits } from './Credits';
import { Toasts } from './Toasts';
import { TopBar } from './TopBar';
import { useCloudSync } from './useCloudSync';
import { MobileWorkspaceNav } from './WorkspaceNav';

export function AppShell() {
  const { projectId } = useParams();
  const { loadLibrary, openProject, closeProject } = useProjectStore.getState();
  const { pathname } = useLocation();
  const main = useRef<HTMLElement>(null);
  const navigating = useNavigation().state !== 'idle';

  useEffect(() => void loadLibrary(), [loadLibrary]);

  // The address bar decides which project is open, so refresh and links always work.
  useEffect(() => {
    if (projectId) void openProject(projectId);
    else closeProject();
  }, [projectId, openProject, closeProject]);

  useCloudSync();

  // A new page begins at its top.
  useEffect(() => void main.current?.scrollTo(0, 0), [pathname]);

  return (
    <Tooltip.Provider delayDuration={400}>
      <div className="flex h-full flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-raised focus:px-3 focus:py-2"
        >
          Skip to content
        </a>
        <TopBar />
        <main ref={main} id="main" tabIndex={-1} aria-busy={navigating} className="min-h-0 flex-1 overflow-y-auto outline-none">
          <Outlet />
          <Credits className="flex py-3 lg:hidden" />
        </main>
        <Credits className="hidden h-7 lg:flex" />
        <MobileWorkspaceNav />
      </div>
      <Toasts />
    </Tooltip.Provider>
  );
}
