import { NavLink, useParams } from 'react-router';
import { buttonClass } from '@/components/ui/buttonStyles';
import { cx } from '@/components/ui/cx';
import { WORKSPACES, workspacePath } from '@/features/workspaces/registry';

/** Tabs in the top bar. Export sits at the end as a button, because it is where every project finishes. */
export function DesktopWorkspaceNav() {
  const { projectId } = useParams();
  return (
    <nav aria-label="Workspaces" className="hidden items-center gap-0.5 lg:flex">
      {WORKSPACES.map(({ id, name, shortName, icon: Icon, accent }) => (
        <NavLink
          key={id}
          to={workspacePath(id, projectId)}
          aria-label={name}
          className={({ isActive }) =>
            id === 'export'
              ? buttonClass(isActive ? 'secondary' : 'primary', 'md', 'ml-3 h-8')
              : cx(
                  'flex h-8 items-center gap-2 rounded-md px-3 transition-colors',
                  isActive ? 'bg-raised text-ink' : 'text-muted hover:bg-raised/60 hover:text-ink',
                )
          }
        >
          <Icon size={16} aria-hidden="true" style={id === 'export' ? undefined : { color: accent }} />
          {shortName}
        </NavLink>
      ))}
    </nav>
  );
}

export function MobileWorkspaceNav() {
  const { projectId } = useParams();
  return (
    <nav
      aria-label="Workspaces"
      className="grid shrink-0 grid-cols-6 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      {WORKSPACES.map(({ id, name, shortName, icon: Icon, accent }) => (
        <NavLink
          key={id}
          to={workspacePath(id, projectId)}
          aria-label={name}
          className={({ isActive }) =>
            cx(
              'flex h-14 flex-col items-center justify-center gap-1 text-[11px] -outline-offset-2',
              isActive ? 'bg-raised text-ink' : 'text-muted',
            )
          }
        >
          <Icon size={18} aria-hidden="true" style={{ color: accent }} />
          {shortName}
        </NavLink>
      ))}
    </nav>
  );
}
