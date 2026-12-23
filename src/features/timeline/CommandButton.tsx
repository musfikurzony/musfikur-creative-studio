import { buttonClass } from '@/components/ui/buttonStyles';
import { Tip } from '@/components/ui/Tip';
import type { Project } from '@/core/project/schema';
import { useEditorStore } from '@/stores/editorStore';
import { EDIT_COMMANDS, isAvailable, runCommand, targetIn, type CommandId } from './editCommands';

/** A button for an editing command. Disabled while there is nothing for it to work on. */
export function CommandButton({ id, project, labelled }: { id: CommandId; project: Project; labelled?: boolean }) {
  const { label, hint, shortcut, icon: Icon } = EDIT_COMMANDS[id];
  const editor = useEditorStore();
  const enabled = isAvailable(id, project, targetIn(project, editor), editor.clipboard !== undefined);
  return (
    <Tip label={shortcut ? `${hint} (${shortcut})` : hint}>
      <button
        type="button"
        aria-label={labelled ? undefined : label}
        disabled={!enabled}
        className={labelled ? buttonClass('secondary', 'md', 'justify-start gap-1.5 px-2 text-[13px] last:odd:col-span-2') : buttonClass('ghost', 'icon')}
        onClick={() => void runCommand(id, project)}
      >
        <Icon size={16} aria-hidden="true" className="shrink-0" />
        {labelled && <span className="truncate">{label}</span>}
      </button>
    </Tip>
  );
}
