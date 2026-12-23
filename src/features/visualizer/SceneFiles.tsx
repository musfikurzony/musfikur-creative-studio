import { SelectField } from '@/components/ui/SelectField';
import type { Project } from '@/core/project/schema';
import { addLogo, setBackground } from '@/core/visualizer/edit';
import { applyEdit } from '@/features/timeline/editCommands';

/** Puts a file of the project behind or in front of the visualizer. */
export function SceneFiles({ project }: { project: Project }) {
  const images = project.assets.filter(({ kind }) => kind === 'image');
  const pictures = project.assets.filter(({ kind }) => kind !== 'audio');
  const options = (assets: Project['assets']) => [['', 'Choose a file…'] as const, ...assets.map(({ id, name }) => [id, name] as const)];
  return (
    <section aria-label="Background and logo" className="mt-6 border-t border-line pt-4">
      <h3 className="mb-3 font-medium">Background and logo</h3>
      {pictures.length === 0 ? (
        <p className="text-[13px] text-muted">Import an image or a video above to put it behind the visualizer.</p>
      ) : (
        <div className="grid gap-3">
          <SelectField label="Put behind everything" value="" options={options(pictures)} onChange={(id) => id && void applyEdit(project.id, 'Background', (p) => setBackground(p, id))} />
          {images.length > 0 && <SelectField label="Add as a logo" value="" options={options(images)} onChange={(id) => id && void applyEdit(project.id, 'Logo', (p) => addLogo(p, id))} />}
        </div>
      )}
    </section>
  );
}
