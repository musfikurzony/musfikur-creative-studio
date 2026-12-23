import { hasSound } from '@/core/timeline/timeline';
import type { MixSource } from './MixRenderer';
import type { MixReader, SampleAnswer, SampleRequest } from './sampleMix';

type Part = Omit<SampleRequest, 'id' | 'files'>;

/** Gets short parts of a mix from a worker that keeps the files open. */
export class MixSampler {
  private readonly getFile: (assetId: string) => Promise<Blob | undefined>;
  private worker: Worker | undefined;
  private onPage: Promise<MixReader> | undefined;
  private readonly waiting = new Map<number, { resolve(answer: SampleAnswer): void; reject(error: Error): void }>();
  private lastId = 0;

  constructor(getFile: (assetId: string) => Promise<Blob | undefined>) {
    this.getFile = getFile;
  }

  async sample(part: Part): Promise<Float32Array> {
    const files = await this.filesFor(part.source);
    if (!this.onPage) {
      const answer = await this.ask({ ...part, files });
      if ('samples' in answer) return answer.samples;
      if ('message' in answer) throw new Error(answer.message);
      // This browser can only decode sound on the page itself.
      this.worker?.terminate();
      this.worker = undefined;
      this.onPage ??= import('./sampleMix').then(({ MixReader }) => new MixReader());
    }
    return (await this.onPage).sample({ ...part, files });
  }

  private ask(request: Omit<SampleRequest, 'id'>): Promise<SampleAnswer> {
    const id = ++this.lastId;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      this.getWorker().postMessage({ id, ...request } satisfies SampleRequest);
    });
  }

  private getWorker(): Worker {
    if (this.worker) return this.worker;
    const worker = new Worker(new URL('./mixSampler.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<SampleAnswer>) => {
      this.waiting.get(data.id)?.resolve(data);
      this.waiting.delete(data.id);
    };
    worker.onerror = (event) => {
      event.preventDefault();
      this.stop(new Error('The sound reader stopped working. Reload the page and try again.'));
    };
    return (this.worker = worker);
  }

  private async filesFor({ clips }: MixSource): Promise<Map<string, Blob>> {
    const files = new Map<string, Blob>();
    for (const id of new Set(clips.filter(hasSound).map((clip) => clip.assetId))) {
      const file = await this.getFile(id);
      if (file) files.set(id, file);
    }
    return files;
  }

  private stop(error: Error) {
    this.worker?.terminate();
    this.worker = undefined;
    for (const { reject } of this.waiting.values()) reject(error);
    this.waiting.clear();
  }

  dispose(): void {
    this.stop(new Error('Stopped.'));
    this.onPage?.then((reader) => reader.close()).catch(() => undefined);
  }
}
