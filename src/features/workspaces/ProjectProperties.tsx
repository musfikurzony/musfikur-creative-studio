import type { Project, ProjectSettings } from '@/core/project/schema';
import { ProjectSettingsFields } from '@/features/projects/ProjectSettingsFields';
import { notify } from '@/stores/notificationStore';
import { errorMessage } from '@/stores/errorMessage';
import { useProjectStore } from '@/stores/projectStore';

export function ProjectProperties({ project }: { project: Project | undefined }) {
  if (!project) {
    return (
      <p className="text-muted">Open a project to change its canvas, frame rate and sample rate.</p>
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
