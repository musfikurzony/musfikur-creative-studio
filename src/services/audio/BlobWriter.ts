import type { StreamTargetChunk } from 'mediabunny';

/**
 * Collects a file that is written in pieces, also when the start is corrected at the end. Browsers can keep blobs on
 * disk, so a large file does not have to fit in memory.
 */
export class BlobWriter {
  private blob = new Blob([]);

  readonly stream: WritableStream<StreamTargetChunk> = new WritableStream({
    write: ({ data, position }) => {
      const { size } = this.blob;
      const gap = position > size ? [new Uint8Array(position - size)] : [];
      this.blob = new Blob([this.blob.slice(0, position), ...gap, data, this.blob.slice(position + data.byteLength)]);
    },
  });

  toBlob(type: string): Blob {
    return this.blob.slice(0, this.blob.size, type);
  }
}
