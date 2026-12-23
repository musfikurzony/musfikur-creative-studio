import { runJob, type Report } from '../audio/workerJob';
import type { FramesJob, FramesResult } from './lookAtFrames';
import type { PeopleJob, PeopleResult } from './people';
import type { SpeechJob, SpeechResult } from './transcribe';

/**
 * What the helpers can ask for. Each runs in a worker of its own, which is closed when it is done or stopped, so the
 * memory of a model is given back at once. Another way of doing the same, such as a service on the internet, only has
 * to replace the function here.
 */
export const requestSubtitles = (job: SpeechJob, onProgress: Report, signal: AbortSignal): Promise<SpeechResult> =>
  runJob(new Worker(new URL('./speech.worker.ts', import.meta.url), { type: 'module' }), job, { onProgress, signal, fallback: async () => (await import('./transcribe')).transcribe });

export const requestFrames = (job: FramesJob, onProgress: Report, signal: AbortSignal): Promise<FramesResult> =>
  runJob(new Worker(new URL('./frames.worker.ts', import.meta.url), { type: 'module' }), job, { onProgress, signal, fallback: async () => (await import('./lookAtFrames')).lookAtFrames });

export const requestPeople = (job: PeopleJob, onProgress: Report, signal: AbortSignal): Promise<PeopleResult> =>
  runJob(new Worker(new URL('./people.worker.ts', import.meta.url), { type: 'module' }), job, { onProgress, signal, fallback: async () => (await import('./people')).findPeople });
