import { create } from 'zustand';
import { exportFormat, type AudioExportSettings } from '@/core/audio/exportFormats';
import type { Project } from '@/core/project/schema';
import { exportParts, type ExportScope } from '@/core/timeline/exportParts';
import type { VideoExportSettings } from '@/core/video/exportSettings';
import { filesFor } from '@/services/audio/mixFiles';
import { requestExport } from '@/services/audio/requestExport';
import { safeFileName, saveFile } from '@/services/saveFile';
import { filesForVideo, requestVideo } from '@/services/video/requestVideo';
import { errorMessage } from './errorMessage';
import { useMediaStore } from './mediaStore';
import { useProjectStore } from './projectStore';

export interface ExportItem {
  id: number;
  projectId: string;
  fileName: string;
  kind: 'audio' | 'video';
  status: 'waiting' | 'working' | 'done' | 'failed' | 'cancelled';
  progress: number;
  secondsLeft?: number;
  message?: string;
  file?: Blob;
  peak?: number;
  /** Whether the file can hold sound above the usual limit. */
  unlimited: boolean;
  details?: string;
  added?: boolean;
}

interface Range {
  start: number;
  end: number;
}
export type ExportRequest =
  | { kind: 'audio'; project: Project; scope: ExportScope; range: Range; settings: AudioExportSettings }
  | { kind: 'video'; project: Project; range: Range; settings: VideoExportSettings };

/** The project is kept as it was when the export was asked for, so editing can go on. */
interface Job {
  item: ExportItem;
  /** Browsers ask before saving several files at once, so those are saved one by one with a button. */
  saves: boolean;
  controller: AbortController;
  run(onProgress: (fraction: number) => void, signal: AbortSignal): Promise<Pick<ExportItem, 'file' | 'peak' | 'details'>>;
}

interface ExportState {
  /** Newest last. Lives outside the page, so an export goes on while the user works elsewhere. */
  items: ExportItem[];
  busy: boolean;
  /** Puts files at the end of the queue. They are made one after the other. */
  add(request: ExportRequest): void;
  /** One file, or everything that is not finished. */
  cancel(id?: number): void;
  save(id: number): void;
  /** Puts the file in the library and the project, to use it like any other. */
  addToProject(id: number): Promise<void>;
  clear(): void;
}

/** Before that, a guess of the time left would jump around. */
const GUESS_AFTER = 0.04;
let nextId = 1;

export const useExportStore = create<ExportState>()((set, get) => {
  const queue: Job[] = [];
  let current: Job | undefined;
  const update = (id: number, change: Partial<ExportItem>) => set(({ items }) => ({ items: items.map((item) => (item.id === id ? { ...item, ...change } : item)) }));

  function itemFor(kind: ExportItem['kind'], project: Project, title: string, extension: string, names: Set<string>, unlimited: boolean): ExportItem {
    const base = safeFileName(title);
    let fileName = `${base}.${extension}`;
    // Two tracks may have the same name.
    for (let n = 2; names.has(fileName.toLowerCase()); n++) fileName = `${base} ${n}.${extension}`;
    names.add(fileName.toLowerCase());
    return { id: nextId++, projectId: project.id, fileName, kind, unlimited, status: 'waiting', progress: 0 };
  }

  function jobsFor(request: ExportRequest, names: Set<string>): Job[] {
    const { project, range } = request;
    if (request.kind === 'video') {
      const { settings } = request;
      const { width, height } = settings.resolution ?? project.settings.canvas;
      const run: Job['run'] = async (onProgress, signal) => {
        const { file, peak, codec } = await requestVideo({ project, files: await filesForVideo(project, range), range, settings }, onProgress, signal);
        return { file, peak, details: `${width} × ${height}, ${codec}` };
      };
      return [{ item: itemFor('video', project, project.name, settings.container, names, false), saves: true, controller: new AbortController(), run }];
    }
    const { settings, scope } = request;
    const parts = exportParts(project, scope);
    return parts.map(({ trackName, source }) => {
      const title = trackName === undefined ? project.name : `${project.name} - ${trackName}`;
      const run: Job['run'] = async (onProgress, signal) =>
        requestExport({ source, files: await filesFor(source), range, sampleRate: project.settings.sampleRate, settings, title }, onProgress, signal);
      return { item: itemFor('audio', project, title, exportFormat(settings.format).extension, names, settings.quality === 32), saves: parts.length === 1, controller: new AbortController(), run };
    });
  }

  async function work() {
    for (current = queue.shift(); current; current = queue.shift()) {
      const { item, saves, controller, run } = current;
      const { signal } = controller;
      const began = performance.now();
      update(item.id, { status: 'working' });
      try {
        const result = await run((progress) => {
          const spent = (performance.now() - began) / 1000;
          update(item.id, { progress, ...(progress > GUESS_AFTER && { secondsLeft: (spent * (1 - progress)) / progress }) });
        }, signal);
        update(item.id, { ...result, status: 'done', progress: 1 });
        if (saves) get().save(item.id);
      } catch (error) {
        update(item.id, signal.aborted ? { status: 'cancelled' } : { status: 'failed', message: errorMessage(error) });
      }
    }
    set({ busy: false });
  }

  return {
    items: [],
    busy: false,
    add(request) {
      const { busy, items } = get();
      // Earlier files are let go of when a new round begins, because they can be large.
      const kept = busy ? items : [];
      const jobs = jobsFor(request, new Set(kept.map((item) => item.fileName.toLowerCase())));
      queue.push(...jobs);
      set({ busy: true, items: [...kept, ...jobs.map(({ item }) => item)] });
      if (!busy) void work();
    },
    cancel(id) {
      for (const job of [...queue]) {
        if (id !== undefined && job.item.id !== id) continue;
        queue.splice(queue.indexOf(job), 1);
        update(job.item.id, { status: 'cancelled' });
      }
      if (current && (id === undefined || current.item.id === id)) current.controller.abort(new DOMException('Export cancelled', 'AbortError'));
    },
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
