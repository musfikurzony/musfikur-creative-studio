/** Builds a 24-bit WAV file from pieces, without ever holding all samples in memory at once. */
export class WavBuilder {
  private readonly parts: Blob[] = [];
  private readonly sampleRate: number;
  private readonly channelCount: number;
  private waiting: Uint8Array<ArrayBuffer>[] = [];
  private bytes = 0;
  frames = 0;

  constructor(sampleRate: number, channelCount: number) {
    this.sampleRate = sampleRate;
    this.channelCount = channelCount;
  }

  add(channels: readonly Float32Array[]): void {
    const frames = channels[0]?.length ?? 0;
    const bytes = new Uint8Array(frames * this.channelCount * 3);
    let at = 0;
    for (let frame = 0; frame < frames; frame++) {
      for (let channel = 0; channel < this.channelCount; channel++) {
        const sample = Math.max(-1, Math.min(1, (channels[channel] ?? channels[0])?.[frame] ?? 0));
        const value = Math.max(-0x80_0000, Math.min(0x7f_ffff, Math.round(sample * 0x80_0000)));
        bytes[at++] = value & 0xff;
        bytes[at++] = (value >> 8) & 0xff;
        bytes[at++] = (value >> 16) & 0xff;
      }
    }
    this.waiting.push(bytes);
    this.bytes += bytes.length;
    this.frames += frames;
    // The browser may move blobs from memory to disk.
    if (this.waiting.length >= 64) this.pack();
  }

  finish(): Blob {
    this.pack();
    const header = new DataView(new ArrayBuffer(44));
    const text = (at: number, value: string) => [...value].forEach((letter, i) => header.setUint8(at + i, letter.charCodeAt(0)));
    const frameSize = this.channelCount * 3;
    text(0, 'RIFF');
    header.setUint32(4, 36 + this.bytes, true);
    text(8, 'WAVEfmt ');
    header.setUint32(16, 16, true);
    header.setUint16(20, 1, true);
    header.setUint16(22, this.channelCount, true);
    header.setUint32(24, this.sampleRate, true);
    header.setUint32(28, this.sampleRate * frameSize, true);
    header.setUint16(32, frameSize, true);
    header.setUint16(34, 24, true);
    text(36, 'data');
    header.setUint32(40, this.bytes, true);
    return new Blob([header, ...this.parts, ...(this.bytes % 2 ? [new Uint8Array(1)] : [])], { type: 'audio/wav' });
  }

  private pack() {
    if (this.waiting.length === 0) return;
    this.parts.push(new Blob(this.waiting));
    this.waiting = [];
  }
}
