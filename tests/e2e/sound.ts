import type { Page } from '@playwright/test';

/** A mono 16-bit WAV file made from a function of time in seconds. */
export function wavFile(name: string, seconds: number, sampleRate: number, sound: (time: number) => number) {
  const frames = Math.round(seconds * sampleRate);
  const buffer = Buffer.alloc(44 + frames * 2);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + frames * 2, 4);
  buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(frames * 2, 40);
  for (let i = 0; i < frames; i++) buffer.writeInt16LE(Math.round(sound(i / sampleRate) * 32767), 44 + i * 2);
  return { name, mimeType: 'audio/wav', buffer };
}

export const sine = (frequency: number, level = 0.5) => (time: number) => level * Math.sin(2 * Math.PI * frequency * time);

interface Listener {
  analyser: AnalyserNode;
  context: AudioContext;
}
declare global {
  interface Window {
    heard?: Listener;
  }
}

/** Listens to exactly what the app sends to the speakers. Call before opening the page. */
export const listen = (page: Page) =>
  page.addInitScript(() => {
    const connect = AudioNode.prototype.connect as (this: AudioNode, ...args: unknown[]) => unknown;
    AudioNode.prototype.connect = function (this: AudioNode, ...args: unknown[]) {
      if (args[0] instanceof AudioDestinationNode) {
        const context = this.context as AudioContext;
        if (window.heard?.context !== context) {
          window.heard = { context, analyser: new AnalyserNode(context, { fftSize: 32768 }) };
        }
        connect.call(this, window.heard.analyser);
      }
      return connect.apply(this, args);
    } as typeof AudioNode.prototype.connect;
  });

/** The loudest sample of the last `seconds`. */
export const level = (page: Page, seconds = 0.1) =>
  page.evaluate((seconds) => {
    if (!window.heard) return 0;
    const { analyser, context } = window.heard;
    const samples = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(samples);
    return Math.max(...samples.slice(-Math.round(seconds * context.sampleRate)).map(Math.abs));
  }, seconds);
