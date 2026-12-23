import { useEffect, useState, type RefObject } from 'react';
import { buttonClass } from '@/components/ui/buttonStyles';
import { Modal } from '@/components/ui/Modal';
import type { ProjectSummary } from '@/core/project/schema';
import { formatDuration } from '@/features/media/formatMedia';
import { projectRepository } from '@/services/storage';
import type { ProjectVersion } from '@/services/storage/projectRepository';
import { errorMessage } from '@/stores/errorMessage';
import { notify } from '@/stores/notificationStore';
import { useProjectStore } from '@/stores/projectStore';
import { timeAgo } from './format';

const moment = new Intl.DateTimeFormat('en', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** Goes back to how a project was. */
export function VersionsDialog({ project, onClose, returnFocus }: { project: ProjectSummary; onClose(): void; returnFocus: RefObject<HTMLElement | null> }) {
  const [versions, setVersions] = useState<ProjectVersion[]>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    projectRepository.listVersions(project.id).then(
      (list) => active && setVersions(list),
      (cause: unknown) => active && setError(errorMessage(cause)),
    );
    return () => {
      active = false;
    };
  }, [project.id]);

  async function restore({ savedAt }: ProjectVersion) {
    setBusy(true);
    try {
      await useProjectStore.getState().restoreVersion(project.id, savedAt);
      onClose();
      notify({ tone: 'info', title: `“${project.name}” is back to ${moment.format(savedAt)}`, detail: 'How it was before is kept under Earlier versions.' });
    } catch (cause) {
      setError(errorMessage(cause));
      setBusy(false);
    }
  }

  return (
    <Modal open wide returnFocus={returnFocus} onOpenChange={(open) => !open && onClose()} title={`Earlier versions of “${project.name}”`} description="Kept by themselves about every ten minutes while you edit, on this device. Restoring one keeps today’s version here too.">
      {error && (
        <p role="alert" className="mb-3 text-danger">
          {error}
        </p>
      )}
      {versions?.length === 0 && <p className="text-muted">There are none yet. The first one is kept after a few minutes of editing.</p>}
      <ul className="grid gap-1">
        {versions?.map((version) => (
          <li key={version.savedAt} className="flex items-center gap-3 rounded-md bg-bg py-1.5 pr-1.5 pl-3">
            <span className="min-w-0 flex-1">
              <span className="block">{moment.format(version.savedAt)}</span>
              <span className="block text-[13px] text-muted">
                {timeAgo(version.savedAt)}, {version.clips === 1 ? '1 clip' : `${version.clips} clips`}, {formatDuration(version.duration)}
              </span>
            </span>
            <button type="button" className={buttonClass('secondary')} disabled={busy} aria-label={`Restore ${moment.format(version.savedAt)}`} onClick={() => void restore(version)}>
              Restore
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
