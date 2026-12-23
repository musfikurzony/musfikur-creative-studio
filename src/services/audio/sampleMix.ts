import { renderMix, type MixSource } from './MixRenderer';
import { NoSoundError, openAudio, type AudioReader } from './openAudio';

export interface SampleRequest {
  id: number;
  source: MixSource;
  /** Files that are missing are left out, and are silent. */
  files: ReadonlyMap<string, Blob>;
  range: { start: number; end: number };
  sampleRate: number;
}

export type SampleAnswer = { id: number; samples: Float32Array<ArrayBuffer> } | { id: number; needsPage: true } | { id: number; message: string };

/** Files kept open. Finding the length of a long MP3 takes a while, so it should happen only once. */
const MOST_OPEN = 8;

/** Reads short parts of the mix, one after the other. */
export class MixReader {
  private readonly open = new Map<string, Promise<AudioReader>>();

  /** Both sides together as one, with the length of the range. */
  async sample({ source, files, range, sampleRate }: Omit<SampleRequest, 'id'>): Promise<Float32Array<ArrayBuffer>> {
    const samples = new Float32Array(Math.round((range.end / 1e6) * sampleRate) - Math.round((range.start / 1e6) * sampleRate));
    let at = 0;
    for await (const [left, right] of renderMix(source, range, sampleRate, (assetId) => this.reader(assetId, files))) {
      for (let i = 0; i < left.length && at < samples.length; i++) samples[at++] = ((left[i] as number) + (right[i] as number)) / 2;
    }
    return samples;
  }

  private async reader(assetId: string, files: ReadonlyMap<string, Blob>): Promise<AudioReader> {
    let known = this.open.get(assetId);
    if (!known) {
      const file = files.get(assetId);
      if (!file) throw new NoSoundError('The file is missing.');
      known = openAudio(file);
      known.catch(() => this.open.delete(assetId));
    }
    // The one used last is at the end.
    this.open.delete(assetId);
    this.open.set(assetId, known);
    const reader = await known;
    return { ...reader, read: (start) => reader.read(start), close: () => this.trim() };
  }

  /** Called when a part is finished, so nothing in use is closed. */
  private trim() {
    for (const [id, reader] of this.open) {
      if (this.open.size <= MOST_OPEN) return;
      this.open.delete(id);
      reader.then((r) => r.close()).catch(() => undefined);
    }
  }

  close(): void {
    for (const reader of this.open.values()) reader.then((r) => r.close()).catch(() => undefined);
    this.open.clear();
  }
}
