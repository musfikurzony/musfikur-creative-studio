import { Check, CircleAlert, Clock, Copy, LoaderCircle, X } from 'lucide-react';
import { buttonClass } from '@/components/ui/buttonStyles';
import { useMediaStore, type ImportJob } from '@/stores/mediaStore';

const STATUS: Record<ImportJob['status'], { Icon: typeof Check; label: string; className: string }> = {
  waiting: { Icon: Clock, label: 'Waiting', className: 'text-muted' },
  working: { Icon: LoaderCircle, label: 'Importing…', className: 'text-video' },
  added: { Icon: Check, label: 'Added', className: 'text-audio' },
  duplicate: { Icon: Copy, label: 'Already in your library', className: 'text-muted' },
  failed: { Icon: CircleAlert, label: 'Not imported', className: 'text-danger' },
  cancelled: { Icon: X, label: 'Cancelled', className: 'text-muted' },
};

function summarize(jobs: ImportJob[]): string {
  const count = (status: ImportJob['status']) => jobs.filter((job) => job.status === status).length;
  const parts = [
    `${count('added')} added`,
    count('duplicate') && `${count('duplicate')} already in your library`,
    count('failed') && `${count('failed')} not imported`,
    count('cancelled') && `${count('cancelled')} cancelled`,
  ];
  return parts.filter(Boolean).join(', ');
}

export function ImportStatus() {
  const { jobs, importing, cancelImport, clearJobs } = useMediaStore();
  if (jobs.length === 0) return null;
  const finished = jobs.filter((job) => job.status !== 'waiting' && job.status !== 'working').length;
  // Afterwards, only list the files that need explaining.
  const listed = importing ? jobs : jobs.filter((job) => job.status !== 'added');

  return (
    <section aria-label="Import" className="mt-5 rounded-lg border border-line bg-surface">
      <div className="flex items-center gap-3 py-2 pr-2 pl-4">
        <p role="status" className="mr-auto font-medium">
          {importing ? `Importing ${finished + 1 > jobs.length ? jobs.length : finished + 1} of ${jobs.length}` : summarize(jobs)}
        </p>
        <button type="button" className={buttonClass('ghost')} onClick={importing ? cancelImport : clearJobs}>
          {importing ? 'Cancel' : 'Dismiss'}
        </button>
      </div>
      {importing && (
        <progress aria-label="Import progress" className="sr-only" value={finished} max={jobs.length} />
      )}
      {importing && (
        <div aria-hidden="true" className="h-0.5 bg-line">
          <div className="h-full bg-video transition-[width]" style={{ width: `${(finished / jobs.length) * 100}%` }} />
        </div>
      )}
      {listed.length > 0 && (
        <ul className="max-h-48 overflow-y-auto border-t border-line px-4 py-2">
          {listed.map(({ id, name, status, message }) => {
            const { Icon, label, className } = STATUS[status];
            return (
              <li key={id} className="flex items-start gap-2.5 py-1">
                <Icon size={15} aria-hidden="true" className={`mt-0.5 shrink-0 ${className}`} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{name}</span>
                  <span className="block text-[13px] text-muted">{message ?? label}</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
