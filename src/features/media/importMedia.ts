import { notify } from '@/stores/notificationStore';
import { protectStorage, useMediaStore } from '@/stores/mediaStore';
import { useProjectStore } from '@/stores/projectStore';

/** Imports files into the library and, when a project is open, into that project as well. */
export async function importMedia(files: readonly File[], projectId: string | undefined): Promise<void> {
  void protectStorage();
  await useMediaStore
    .getState()
    .importFiles(files, projectId ? (item) => useProjectStore.getState().addMedia(projectId, [item]) : undefined);
}

/** Imports a file and uses it wherever the project used a missing one. */
export const replaceMedia = (file: File, projectId: string, assetId: string): Promise<void> =>
  useMediaStore.getState().importFiles([file], (item) => useProjectStore.getState().replaceMedia(projectId, assetId, item));

/** Dropping a folder gives us an entry that cannot be read, so folders are left out with an explanation. */
export function droppedFiles(transfer: DataTransfer): File[] {
  const files: File[] = [];
  let folders = 0;
  for (const item of transfer.items) {
    if (item.kind !== 'file') continue;
    if (item.webkitGetAsEntry?.()?.isDirectory) {
      folders += 1;
      continue;
    }
    const file = item.getAsFile();
    if (file) files.push(file);
  }
  if (folders) notify({ tone: 'error', title: 'Folders can’t be imported', detail: 'Open the folder and drop its files instead.' });
  return files;
}
