import { Check, CircleAlert, LoaderCircle } from 'lucide-react';
import { useRef, useState } from 'react';
import { MAX_NAME_LENGTH, type Project } from '@/core/project/schema';
import { notify } from '@/stores/notificationStore';
import { errorMessage } from '@/stores/errorMessage';
import { useProjectStore } from '@/stores/projectStore';

/** The project name, editable in place. Enter or clicking away saves, Escape cancels. */
export function ProjectTitle({ project }: { project: Project }) {
  const [draft, setDraft] = useState<string>();
  const cancelled = useRef(false);

  async function commit() {
    if (cancelled.current || draft === undefined || draft.trim() === '' || draft.trim() === project.name) {
      cancelled.current = false;
      setDraft(undefined);
      return;
    }
    try {
      await useProjectStore.getState().renameProject(project.id, draft);
      setDraft(undefined);
    } catch (error) {
      // Keep the draft on screen so nothing typed is lost.
      notify({ tone: 'error', title: 'The new name wasn’t saved', detail: errorMessage(error) });
    }
  }

  return (
    <div className="flex min-w-0 items-center gap-2 border-l border-line pl-2.5">
      <input
        aria-label="Project name"
        title="Click to rename"
        className="h-8 max-w-64 min-w-16 truncate rounded-md border border-transparent bg-transparent px-2 font-medium field-sizing-content hover:border-line-strong focus:border-line-strong focus:bg-bg pointer-coarse:h-11 pointer-coarse:text-base"
        maxLength={MAX_NAME_LENGTH}
        value={draft ?? project.name}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(event) => {
          if (event.key === 'Escape') cancelled.current = true;
          if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur();
        }}
      />
      <SaveStatus />
    </div>
  );
}

function SaveStatus() {
  const save = useProjectStore((state) => state.save);
  const { Icon, label, className } = {
    saved: { Icon: Check, label: 'Saved on this device', className: 'text-muted' },
    saving: { Icon: LoaderCircle, label: 'Saving…', className: 'text-muted' },
    error: { Icon: CircleAlert, label: 'Last change not saved', className: 'text-danger' },
  }[save];
  return (
    <span role="status" className={`flex shrink-0 items-center gap-1.5 text-[13px] ${className}`}>
      <Icon size={14} aria-hidden="true" />
      <span className="sr-only sm:not-sr-only">{label}</span>
    </span>
  );
}
