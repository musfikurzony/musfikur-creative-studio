import { Copy, EllipsisVertical, PencilLine, Trash2 } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { useRef, useState, type SubmitEvent } from 'react';
import { buttonClass } from '@/components/ui/buttonStyles';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { MAX_NAME_LENGTH, projectNameSchema, type ProjectSummary } from '@/core/project/schema';
import { notify } from '@/stores/notificationStore';
import { errorMessage, useProjectStore } from '@/stores/projectStore';

const itemClass =
  'flex h-9 cursor-pointer items-center gap-2.5 rounded-sm px-2.5 outline-none data-highlighted:bg-line pointer-coarse:h-11';

/** Rename, duplicate and delete. Used wherever a project is listed. */
export function ProjectMenu({ project }: { project: ProjectSummary }) {
  const [dialog, setDialog] = useState<'rename' | 'delete'>();
  const trigger = useRef<HTMLButtonElement>(null);
  const close = () => {
    setDialog(undefined);
    // Back to the button that opened it, or keyboard users would lose their place.
    requestAnimationFrame(() => trigger.current?.focus());
  };

  async function duplicate() {
    try {
      const copy = await useProjectStore.getState().duplicateProject(project.id);
      notify({ tone: 'info', title: `Created “${copy.name}”` });
    } catch (error) {
      notify({ tone: 'error', title: 'The project wasn’t duplicated', detail: errorMessage(error) });
    }
  }

  return (
    <>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger ref={trigger} aria-label={`Actions for ${project.name}`} className={buttonClass('ghost', 'icon')}>
          <EllipsisVertical size={17} aria-hidden="true" />
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="end"
            sideOffset={4}
            className="z-40 min-w-40 rounded-md border border-line-strong/60 bg-raised p-1 shadow-xl"
          >
            <DropdownMenu.Item className={itemClass} onSelect={() => setDialog('rename')}>
              <PencilLine size={15} aria-hidden="true" /> Rename
            </DropdownMenu.Item>
            <DropdownMenu.Item className={itemClass} onSelect={() => void duplicate()}>
              <Copy size={15} aria-hidden="true" /> Duplicate
            </DropdownMenu.Item>
            <DropdownMenu.Item className={`${itemClass} text-danger`} onSelect={() => setDialog('delete')}>
              <Trash2 size={15} aria-hidden="true" /> Delete
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      {dialog === 'rename' && <RenameDialog project={project} onClose={close} />}
      {dialog === 'delete' && <DeleteDialog project={project} onClose={close} />}
    </>
  );
}

function RenameDialog({ project, onClose }: { project: ProjectSummary; onClose(): void }) {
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
    <Modal open onOpenChange={(open) => !open && onClose()} title="Rename project">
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

function DeleteDialog({ project, onClose }: { project: ProjectSummary; onClose(): void }) {
  const [error, setError] = useState<string>();

  async function confirm() {
    try {
      await useProjectStore.getState().deleteProject(project.id);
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
      onOpenChange={(open) => !open && onClose()}
      title={`Delete “${project.name}”?`}
      description="This removes the project from this device. You can’t undo it."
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
