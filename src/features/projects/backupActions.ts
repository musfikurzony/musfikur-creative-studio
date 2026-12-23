import { BACKUP_EXTENSION, readBackup, writeBackup, type BackupMedia } from '@/services/backup/projectBackup';
import { safeFileName, saveFile } from '@/services/saveFile';
import { mediaRepository, projectRepository } from '@/services/storage';
import { useMediaStore } from '@/stores/mediaStore';
import { useProjectStore } from '@/stores/projectStore';

/** Saves a project and its media as one file. Returns how many media files were missing. */
export async function saveBackup(projectId: string): Promise<{ missing: number }> {
  const project = await projectRepository.get(projectId);
  if (!project) throw new Error('This project no longer exists on this device.');
  const items = new Map((await mediaRepository.list()).map((item) => [item.id, item]));
  const media: BackupMedia[] = [];
  for (const { id } of project.assets) {
    const item = items.get(id);
    const file = await mediaRepository.getFile(id);
    if (item && file) media.push({ item, file, thumbnail: (await mediaRepository.getThumbnail(id)) ?? null });
  }
  saveFile(writeBackup({ project, media }), safeFileName(project.name) + BACKUP_EXTENSION);
  return { missing: project.assets.length - media.length };
}

/** Opens a backup as a new project. Existing projects and media are never replaced. */
export async function openBackup(file: File) {
  const { project, media } = await readBackup(file);
  const { restore, remove } = useMediaStore.getState();
  const added = await restore(media);
  try {
    return await useProjectStore.getState().restoreProject(project);
  } catch (error) {
    await Promise.allSettled(added.map(remove));
    throw error;
  }
}
