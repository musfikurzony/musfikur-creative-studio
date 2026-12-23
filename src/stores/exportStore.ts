import { create } from 'zustand';
import { exportFormat, type AudioExportSettings } from '@/core/audio/exportFormats';
import type { Project } from '@/core/project/schema';
import { exportParts, type ExportScope } from '@/core/timeline/exportParts';
import { filesFor } from '@/services/audio/mixFiles';
import { requestExport } from '@/services/audio/requestExport';
import { safeFileName, saveFile } from '@/services/saveFile';
import { errorMessage } from './errorMessage';
import { useMediaStore } from './mediaStore';
import { useProjectStore } from './projectStore';

export interface ExportItem {
  id: number;
  projectId: string;
  fileName: string;
  settings: AudioExportSettings;
  status: 'waiting' | 'working' | 'done' | 'failed' | 'cancelled';
  progress: number;
  message?: string;
  file?: Blob;
  peak?: number;
  added?: boolean;
}

interface ExportRequest {
  project: Project;
  scope: ExportScope;
  range: { start: number; end: number };
  settings: AudioExportSettings;
}

interface ExportState {
  /** Newest last. Lives outside the page, so an export goes on while the user works elsewhere. */
  items: ExportItem[];
  busy: boolean;
  start(request: ExportRequest): Promise<void>;
  cancel(): void;
  save(id: number): void;
  /** Puts the file in the library and the project, to use it like any other sound. */
  addToProject(id: number): Promise<void>;
  clear(): void;
}

let nextId = 1;

export const useExportStore = create<ExportState>()((set, get) => {
  let controller = new AbortController();
  const update = (id: number, change: Partial<ExportItem>) => set(({ items }) => ({ items: items.map((item) => (item.id === id ? { ...item, ...change } : item)) }));

  return {
    items: [],
    busy: false,
    async start({ project, scope, range, settings }) {
      if (get().busy) return;
      const parts = exportParts(project, scope);
      const { extension } = exportFormat(settings.format);
      const names = new Set<string>();
      const jobs = parts.map((part) => {
        const base = safeFileName(part.trackName === undefined ? project.name : `${project.name} - ${part.trackName}`);
        let name = base;
        // Two tracks may have the same name.
        for (let n = 2; names.has(name.toLowerCase()); n++) name = `${base} ${n}`;
        names.add(name.toLowerCase());
        const item: ExportItem = { id: nextId++, projectId: project.id, fileName: `${name}.${extension}`, settings, status: 'waiting', progress: 0 };
        return { part, item };
      });
      controller = new AbortController();
      const { signal } = controller;
      // Earlier files are let go of, because they can be large.
      set({ busy: true, items: jobs.map(({ item }) => item) });
      try {
        for (const { part, item } of jobs) {
          if (signal.aborted) {
            update(item.id, { status: 'cancelled' });
            continue;
          }
          update(item.id, { status: 'working' });
          try {
            const { file, peak } = await requestExport(
              { source: part.source, files: await filesFor(part.source), range, sampleRate: project.settings.sampleRate, settings, title: part.trackName === undefined ? project.name : `${project.name} - ${part.trackName}` },
              (progress) => update(item.id, { progress }),
              signal,
            );
            update(item.id, { status: 'done', progress: 1, file, peak });
            // Browsers ask before saving several files at once, so those are saved one by one with a button.
            if (jobs.length === 1) get().save(item.id);
          } catch (error) {
            update(item.id, signal.aborted ? { status: 'cancelled' } : { status: 'failed', message: errorMessage(error) });
          }
        }
      } finally {
        set({ busy: false });
      }
    },
    cancel: () => controller.abort(new DOMException('Export cancelled', 'AbortError')),
    save(id) {
      const item = get().items.find((i) => i.id === id);
      if (item?.file) saveFile(item.file, item.fileName);
    },
    async addToProject(id) {
      const item = get().items.find((i) => i.id === id);
      if (!item?.file) return;
      await useMediaStore.getState().importFiles([new File([item.file], item.fileName, { type: item.file.type })], async (media) => {
        await useProjectStore.getState().addMedia(item.projectId, [media]);
        update(id, { added: true });
      });
      const failed = useMediaStore.getState().jobs.find((job) => job.status === 'failed');
      if (failed) throw new Error(failed.message);
    },
    clear: () => set((state) => (state.busy ? {} : { items: [] })),
  };
});
