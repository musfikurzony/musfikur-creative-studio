import { EffectChain } from '@/core/dsp/EffectChain';
import { CAPTURE_PROCESSOR, EFFECTS_PROCESSOR, type CaptureEvent, type CaptureMessage, type EffectsMessage, type EffectsOptions } from './protocol';

// TypeScript has no built-in description of the place where worklets run.
declare const sampleRate: number;
declare const currentTime: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, processor: new (options: { processorOptions: unknown }) => AudioWorkletProcessor): void;

/** Runs a row of effects on the browser's audio thread. */
class EffectsProcessor extends AudioWorkletProcessor {
  private readonly chain: EffectChain;
  private running = true;

  constructor({ processorOptions }: { processorOptions: unknown }) {
    super();
    const { effects, wait } = processorOptions as EffectsOptions;
    this.chain = new EffectChain(sampleRate, wait);
    this.chain.update(effects);
    this.port.onmessage = ({ data }: MessageEvent<EffectsMessage>) => {
      if (data.type === 'update') this.chain.update(data.effects);
      else this.running = false;
    };
  }

  process([input]: Float32Array[][], [output]: Float32Array[][]): boolean {
    const [left, right] = output ?? [];
    if (!left || !right) return this.running;
    // Without input the effects still run, so that echoes ring out.
    const from = input?.[0];
    if (from) {
      left.set(from);
      right.set(input[1] ?? from);
    }
    this.chain.process(left, right);
    return this.running;
  }
}

const BLOCK = 4096;

/** Passes what the microphone hears to the page, in larger pieces. */
class CaptureProcessor extends AudioWorkletProcessor {
  private readonly channelCount: number;
  private channels: Float32Array[];
  private filled = 0;
  private time = 0;
  private paused = false;
  private running = true;

  constructor({ processorOptions }: { processorOptions: unknown }) {
    super();
    this.channelCount = (processorOptions as { channels: number }).channels;
    this.channels = this.empty();
    this.port.onmessage = ({ data }: MessageEvent<CaptureMessage>) => {
      if (data.type === 'resume') this.paused = false;
      else {
        this.send();
        this.paused = true;
        if (data.type === 'finish') {
          this.running = false;
          this.port.postMessage({ type: 'finished' } satisfies CaptureEvent);
        }
      }
    };
  }

  private empty() {
    return Array.from({ length: this.channelCount }, () => new Float32Array(BLOCK));
  }

  process([input]: Float32Array[][]): boolean {
    const first = input?.[0];
    if (this.paused || !first) return this.running;
    if (this.filled === 0) this.time = currentTime;
    this.channels.forEach((channel, index) => channel.set(input[index] ?? first, this.filled));
    this.filled += first.length;
    if (this.filled >= BLOCK) this.send();
    return this.running;
  }

  private send() {
    if (this.filled === 0) return;
    const channels = this.channels.map((channel) => channel.slice(0, this.filled));
    this.port.postMessage({ type: 'block', block: { time: this.time, channels } } satisfies CaptureEvent, channels.map((channel) => channel.buffer));
    this.channels = this.empty();
    this.filled = 0;
  }
}

registerProcessor(EFFECTS_PROCESSOR, EffectsProcessor);
registerProcessor(CAPTURE_PROCESSOR, CaptureProcessor);
