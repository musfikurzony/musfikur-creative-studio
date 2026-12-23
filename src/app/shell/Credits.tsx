import { cx } from '@/components/ui/cx';
import { APP_VERSION, CREDIT } from '../version';
import { useNewVersion } from './useNewVersion';

/** Who made the app and which version is open. Tells when a newer one is online. */
export function Credits({ className }: { className?: string }) {
  const newer = useNewVersion();
  return (
    <footer className={cx('shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line bg-surface px-4 text-[12px] text-muted', className)}>
      <p>{CREDIT}</p>
      <p className="tabular-nums">
        Version {APP_VERSION}
        {newer && (
          <>
            {'. '}
            <button type="button" className="text-video underline" onClick={() => window.location.reload()}>
              Reload to use version {newer}
            </button>
          </>
        )}
      </p>
    </footer>
  );
}
