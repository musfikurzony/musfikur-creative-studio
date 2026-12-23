import { Link } from 'react-router';
import { buttonClass } from '@/components/ui/buttonStyles';
import type { Project, ProjectSettings } from '@/core/project/schema';
import { ProjectSettingsFields } from '@/features/projects/ProjectSettingsFields';
import { notify } from '@/stores/notificationStore';
import { errorMessage } from '@/stores/errorMessage';
import { useProjectStore } from '@/stores/projectStore';

export function ProjectProperties({ project }: { project: Project | undefined }) {
  if (!project) {
    return (
      <div className="text-muted">
        <p>Open a project to change its canvas, frame rate and sample rate.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link to="/projects/new" className={buttonClass('primary')}>
            New project
          </Link>
          <Link to="/projects" className={buttonClass()}>
            Open project
          </Link>
        </div>
      </div>
    );
  }

  async function save(settings: ProjectSettings) {
    if (!project) return;
    try {
      await useProjectStore.getState().updateSettings(project.id, settings);
    } catch (error) {
      notify({ tone: 'error', title: 'The setting wasn’t saved', detail: errorMessage(error) });
    }
  }

  return <ProjectSettingsFields settings={project.settings} onChange={(settings) => void save(settings)} />;
}
