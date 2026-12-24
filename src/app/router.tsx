import { createBrowserRouter, redirect, type RouteObject } from 'react-router';
import { findWorkspace, workspacePath } from '@/features/workspaces/registry';
import { useUiStore } from '@/stores/uiStore';
import { NotFound, RouteCrash } from './ErrorScreens';
import { AppShell } from './shell/AppShell';

const workspaceRoute = {
  lazy: async () => ({ Component: (await import('@/features/workspaces/WorkspacePage')).WorkspacePage }),
};

export const routes: RouteObject[] = [
  {
    element: <AppShell />,
    errorElement: <RouteCrash />,
    HydrateFallback: () => null,
    children: [
      {
        // Inner boundary: a broken screen leaves the shell in place.
        errorElement: <RouteCrash />,
        children: [
          {
            index: true,
            lazy: async () => ({ Component: (await import('@/features/dashboard/DashboardPage')).DashboardPage }),
          },
          {
            path: 'projects',
            lazy: async () => ({ Component: (await import('@/features/projects/ProjectLibraryPage')).ProjectLibraryPage }),
          },
          {
            path: 'projects/new',
            lazy: async () => ({ Component: (await import('@/features/projects/NewProjectPage')).NewProjectPage }),
          },
          {
            path: 'projects/:projectId',
            loader: ({ params }) => {
              const id = params['projectId'] ?? '';
              const last = findWorkspace(useUiStore.getState().lastWorkspace[id]);
              return redirect(workspacePath(last?.id ?? 'video', id));
            },
          },
          {
            path: 'account',
            lazy: async () => ({ Component: (await import('@/features/account/AccountPage')).AccountPage }),
          },
          { path: 'projects/:projectId/:workspaceId', ...workspaceRoute },
          { path: 'workspaces/:workspaceId', ...workspaceRoute },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
];

export const createRouter = () => createBrowserRouter(routes);
