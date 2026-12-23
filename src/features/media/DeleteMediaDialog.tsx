import { useState } from 'react';
import { buttonClass } from '@/components/ui/buttonStyles';
import { Modal } from '@/components/ui/Modal';
import { errorMessage } from '@/stores/errorMessage';
import { useMediaStore } from '@/stores/mediaStore';
import { useProjectStore } from '@/stores/projectStore';
import type { MediaDialogProps } from './MediaDetailsDialog';

export function DeleteMediaDialog({ item, onClose, returnFocus }: MediaDialogProps) {
  const projects = useProjectStore((state) => state.library.projects).filter((p) => p.assetIds.includes(item.id));
  const [error, setError] = useState<string>();

  async function confirm() {
    try {
      await useMediaStore.getState().remove(item.id);
      onClose();
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }

  return (
    <Modal
      open
      alert
      returnFocus={returnFocus}
      onOpenChange={(open) => !open && onClose()}
      title={`Delete “${item.name}”?`}
      description="This removes the app’s copy from this device. The original file on your computer isn’t touched."
    >
      {projects.length > 0 && (
        <div className="mb-4 rounded-md border border-danger/60 px-3 py-2">
          <p>
            {projects.length === 1 ? 'A project uses this file' : `${projects.length} projects use this file`}. It will show as
            missing in:
          </p>
          <ul className="mt-1 max-h-24 overflow-y-auto text-muted">
            {projects.map((project) => (
              <li key={project.id} className="truncate">
                {project.name}
              </li>
            ))}
          </ul>
        </div>
      )}
      {error && (
        <p role="alert" className="mb-4 text-danger">
          The file wasn’t deleted. {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" className={buttonClass('ghost')} onClick={onClose}>
          Cancel
        </button>
        <button type="button" className={buttonClass('danger')} onClick={() => void confirm()}>
          Delete file
        </button>
      </div>
    </Modal>
  );
}
