import { buttonClass } from '@/components/ui/buttonStyles';
import type { Project } from '@/core/project/schema';
import { hasSound } from '@/core/timeline/timeline';
import { addVisual, restyleVisual } from '@/core/visualizer/edit';
import { VISUAL_PRESETS } from '@/core/visualizer/presets';
import { applyEdit } from '@/features/timeline/editCommands';
import { useEditorStore } from '@/stores/editorStore';
import { PresetPicture } from './PresetPicture';

/** The ready-made designs. They change the selected visualizer, or add a new one. */
export function VisualGallery({ project }: { project: Project }) {
  const clipId = useEditorStore((state) => state.clipId);
  const selectClip = useEditorStore((state) => state.selectClip);
  const selected = project.clips.find((clip) => clip.id === clipId && clip.visual);
  const silent = !project.clips.some(hasSound);
  return (
    <section aria-label="Designs" className="mt-6 border-t border-line pt-4">
      <h3 className="font-medium">Designs</h3>
      <p className="mt-1 mb-3 text-[13px] text-muted">
        {selected ? 'Changes the selected visualizer.' : silent ? 'Add a song to the timeline first, so that there is something to move to.' : 'Adds a visualizer for the whole project.'}
      </p>
      <div className="grid grid-cols-2 gap-2">
        {VISUAL_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className="grid gap-1.5 rounded-md border border-line bg-bg p-1.5 text-left text-[13px] hover:border-line-strong hover:bg-raised"
            onClick={() => void applyEdit(project.id, selected ? 'Change design' : 'Add visualizer', (p) => (selected ? restyleVisual(p, selected.id, preset) : addVisual(p, preset)))}
          >
            <PresetPicture preset={preset} />
            <span className="truncate px-0.5">{preset.name}</span>
          </button>
        ))}
      </div>
      {selected && (
        <button type="button" className={buttonClass('ghost', 'md', 'mt-2 h-8 w-full')} onClick={() => selectClip(undefined)}>
          Add another visualizer instead
        </button>
      )}
    </section>
  );
}
