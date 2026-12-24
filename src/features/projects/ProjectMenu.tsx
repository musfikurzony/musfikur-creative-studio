import { Archive, Copy, History, PencilLine, Trash2 } from 'lucide-react';
import { useRef, useState, type RefObject, type SubmitEvent } from 'react';
import { ActionMenu } from '@/components/ui/ActionMenu';
import { buttonClass } from '@/components/ui/buttonStyles';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { MAX_NAME_LENGTH, projectNameSchema, type ProjectSummary } from '@/core/project/schema';
import { notify } from '@/stores/notificationStore';
import { errorMessage } from '@/stores/errorMessage';
import { syncRepository } from '@/services/storage';
import { useCloudStore } from '@/stores/cloudStore';
import { useProjectStore } from '@/stores/projectStore';
import { VersionsDialog } from './VersionsDialog';
import { saveBackup } from './backupActions';

/** Rename, duplicate, back up and delete. Used wherever a project is listed. */
export function ProjectMenu({ project }: { project: ProjectSummary }) {
  const [dialog, setDialog] = useState<'rename' | 'versions' | 'delete'>();
  const trigger = useRef<HTMLButtonElement>(null);
  const close = () => setDialog(undefined);

  async function duplicate() {
    try {
      const copy = await useProjectStore.getState().duplicateProject(project.id);
      notify({ tone: 'info', title: `Created “${copy.name}”` });
    } catch (error) {
      notify({ tone: 'error', title: 'The project wasn’t duplicated', detail: errorMessage(error) });
    }
  }

  async function backUp() {
    try {
      const { missing } = await saveBackup(project.id);
      if (missing) {
        notify({
          tone: 'error',
          title: 'Backup saved without some media',
          detail: `${missing === 1 ? 'One file is' : `${missing} files are`} missing from this device.`,
        });
      }
    } catch (error) {
      notify({ tone: 'error', title: 'The backup wasn’t saved', detail: errorMessage(error) });
    }
  }

  return (
    <>
      <ActionMenu
        ref={trigger}
        label={`Actions for ${project.name}`}
        actions={[
          { label: 'Rename', icon: PencilLine, onSelect: () => setDialog('rename') },
          { label: 'Duplicate', icon: Copy, onSelect: () => void duplicate() },
          { label: 'Save backup', icon: Archive, onSelect: () => void backUp() },
          { label: 'Earlier versions', icon: History, onSelect: () => setDialog('versions') },
          { label: 'Delete', icon: Trash2, danger: true, onSelect: () => setDialog('delete') },
        ]}
      />
      {dialog === 'rename' && <RenameDialog project={project} onClose={close} returnFocus={trigger} />}
      {dialog === 'versions' && <VersionsDialog project={project} onClose={close} returnFocus={trigger} />}
      {dialog === 'delete' && <DeleteDialog project={project} onClose={close} returnFocus={trigger} />}
    </>
  );
}

interface DialogProps {
  project: ProjectSummary;
  onClose(): void;
  returnFocus: RefObject<HTMLElement | null>;
}

function RenameDialog({ project, onClose, returnFocus }: DialogProps) {
  const [name, setName] = useState(project.name);
  const [error, setError] = useState<string>();

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!projectNameSchema.safeParse(name).success) {
      setError('Give the project a name.');
      return;
    }
    try {
      await useProjectStore.getState().renameProject(project.id, name);
      onClose();
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }

  return (
    <Modal open returnFocus={returnFocus} onOpenChange={(open) => !open && onClose()} title="Rename project">
      <form onSubmit={(event) => void submit(event)}>
        <Field label="Name" error={error}>
          {(props) => (
            <input
              {...props}
              className="field"
              maxLength={MAX_NAME_LENGTH}
              autoComplete="off"
              value={name}
              onFocus={(event) => event.target.select()}
              onChange={(event) => {
                setName(event.target.value);
                setError(undefined);
              }}
            />
          )}
        </Field>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className={buttonClass('ghost')} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={buttonClass('primary')}>
            Rename
          </button>
        </div>
      </form>
    </Modal>
  );
}

function DeleteDialog({ project, onClose, returnFocus }: DialogProps) {
  const isSynced = useCloudStore((state) => state.user !== undefined);
  const [error, setError] = useState<string>();

  async function confirm() {
    try {
      await useProjectStore.getState().deleteProject(project.id);
      // Someone who is signed out deletes it only here. It comes back when they sign in.
      if (!isSynced) await syncRepository.forget(project.id);
      onClose();
      notify({ tone: 'info', title: `Deleted “${project.name}”` });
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
      title={`Delete “${project.name}”?`}
      description={`This removes the project from ${isSynced ? 'all your devices' : 'this device'}. You can’t undo it, and its earlier versions go too. Its media stays in the Media Library.`}
    >
      {error && (
        <p role="alert" className="mb-4 text-danger">
          The project wasn’t deleted. {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" className={buttonClass('ghost')} onClick={onClose}>
          Cancel
        </button>
        <button type="button" className={buttonClass('danger')} onClick={() => void confirm()}>
          Delete project
        </button>
      </div>
    </Modal>
  );
}
