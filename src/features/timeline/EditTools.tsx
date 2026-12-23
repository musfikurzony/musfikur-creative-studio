import type { Project } from '@/core/project/schema';
import { formatTimecode } from '@/core/time/format';
import { useEditorStore } from '@/stores/editorStore';
import { AnalyzeButton } from '@/features/analysis/AnalyzeDialog';
import { CommandButton } from './CommandButton';
import { targetIn, type CommandId } from './editCommands';

const VIDEO_TOOLS: CommandId[] = ['split', 'freeze', 'reverse', 'duplicate', 'join', 'silence', 'crossfade', 'fade-in', 'fade-out', 'trim'];
const TOOLS: CommandId[] = ['split', 'join', 'fade-in', 'fade-out', 'crossfade', 'reverse', 'silence', 'duplicate', 'trim'];

/** The labelled editing tools in the side panel. */
export function EditTools({ project, forVideo }: { project: Project; forVideo: boolean }) {
  const editor = useEditorStore();
  const target = targetIn(project, editor);
  if (project.clips.length === 0) return null;
  return (
    <section aria-label="Edit" className="mt-6 border-t border-line pt-4">
      <h3 className="font-medium">Edit</h3>
      <p className="mt-1 mb-3 text-[13px] text-muted">
        {!target && 'Click a clip, or drag across it to select a part.'}
        {target && 'clipId' in target && 'Works on the selected clip.'}
        {target && 'range' in target && `Works on ${formatTimecode(target.range.start, 2)} to ${formatTimecode(target.range.end, 2)}.`}
      </p>
      <div className="grid grid-cols-2 gap-1.5">
        {(forVideo ? VIDEO_TOOLS : TOOLS).map((id) => (
          <CommandButton key={id} id={id} project={project} labelled />
        ))}
      </div>
      <AnalyzeButton project={project} />
    </section>
  );
}
