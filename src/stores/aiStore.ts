import { create } from 'zustand';
import { errorMessage } from './errorMessage';

export interface AiWork {
  helper: string;
  projectId: string;
  stage: string;
  /** From 0 to 1. Undefined when it is not known how much there is to do. */
  fraction?: number | undefined;
}

export interface AiOutcome {
  helper: string;
  projectId: string;
  failed: boolean;
  text: string;
}

interface AiState {
  /** One at a time, because each uses the whole computer. Lives outside the page, so it goes on in another workspace. */
  work: AiWork | undefined;
  outcome: AiOutcome | undefined;
  /** `job` returns what to tell the user when it is done. */
  run(helper: string, projectId: string, job: (report: (fraction: number | undefined, stage?: string) => void, signal: AbortSignal) => Promise<string>): Promise<void>;
  cancel(): void;
  clear(): void;
}

export const useAiStore = create<AiState>()((set, get) => {
  let controller = new AbortController();
  return {
    work: undefined,
    outcome: undefined,
    async run(helper, projectId, job) {
      if (get().work) return;
      const { signal } = (controller = new AbortController());
      set({ work: { helper, projectId, stage: 'Starting' }, outcome: undefined });
      const report = (fraction: number | undefined, stage?: string) => {
        const { work } = get();
        if (work && !signal.aborted) set({ work: { ...work, fraction, stage: stage ?? work.stage } });
      };
      try {
        const text = await job(report, signal);
        set({ outcome: { helper, projectId, failed: false, text } });
      } catch (error) {
        if (!signal.aborted) set({ outcome: { helper, projectId, failed: true, text: errorMessage(error) } });
      } finally {
        set({ work: undefined });
      }
    },
    cancel: () => controller.abort(new DOMException('Stopped', 'AbortError')),
    clear: () => set({ outcome: undefined }),
  };
});
