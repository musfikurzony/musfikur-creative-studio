import { LevelMeter, type Levels } from './LevelMeter';
import { WavBuilder } from './wav';
import { loadWorklet } from './worklet/loadWorklet';
import { CAPTURE_PROCESSOR, type CaptureEvent, type CaptureMessage } from './worklet/protocol';

export interface RecorderOptions {
  /** Undefined takes the browser's default microphone. */
  deviceId: string | undefined;
  channels: 1 | 2;
  monitor: boolean;
}

export interface Recording {
  file: Blob;
  seconds: number;
  /** When the first sample was captured, on the audio clock. */
  startTime: number;
  /** How long sound takes from the microphone to the app, in seconds. */
  inputLatency: number;
}

/** Explains why the microphone cannot be used, in words that help. */
export function microphoneProblem(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError') return 'The browser is blocking the microphone. Click the icon next to the web address, allow the microphone, and try again.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No microphone was found. Connect one and try again.';
  if (name === 'NotReadableError') return 'Another program is using the microphone. Close it and try again.';
  return error instanceof Error ? error.message : 'The microphone didn’t start.';
}

/** Records the microphone without the browser's phone-call processing, which would spoil music. */
export class Recorder {
  private readonly stream: MediaStream;
  private readonly source: MediaStreamAudioSourceNode;
  private readonly monitor: GainNode;
  private readonly capture: AudioWorkletNode;
  private readonly meter: LevelMeter;
  private readonly wav: WavBuilder;
  private readonly context: AudioContext;
  private startTime: number | undefined;
  private onFinished: (() => void) | undefined;

  static async open(context: AudioContext, { deviceId, channels, monitor }: RecorderOptions, onLost: () => void): Promise<Recorder> {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser can’t record sound.');
    const resumed = context.resume();
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        ...(deviceId && { deviceId: { exact: deviceId } }),
        channelCount: { ideal: channels },
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    try {
      await Promise.all([resumed, loadWorklet(context)]);
      return new Recorder(context, stream, channels, monitor, onLost);
    } catch (error) {
      for (const track of stream.getTracks()) track.stop();
      throw error;
    }
  }

  private constructor(context: AudioContext, stream: MediaStream, channels: 1 | 2, monitor: boolean, onLost: () => void) {
    this.context = context;
    this.stream = stream;
    this.wav = new WavBuilder(context.sampleRate, channels);
    this.source = new MediaStreamAudioSourceNode(context, { mediaStream: stream });
    this.monitor = new GainNode(context, { gain: monitor ? 1 : 0 });
    this.source.connect(this.monitor).connect(context.destination);
    this.meter = new LevelMeter(context);
    this.meter.listenTo(this.source);
    this.capture = new AudioWorkletNode(context, CAPTURE_PROCESSOR, {
      numberOfOutputs: 0,
      channelCount: channels,
      channelCountMode: 'explicit',
      processorOptions: { channels },
    });
    this.capture.port.onmessage = ({ data }: MessageEvent<CaptureEvent>) => {
      if (data.type === 'finished') this.onFinished?.();
      else {
        this.startTime ??= data.block.time;
        this.wav.add(data.block.channels);
      }
    };
    this.source.connect(this.capture);
    stream.getAudioTracks()[0]?.addEventListener('ended', onLost);
  }

  get seconds(): number {
    return this.wav.frames / this.context.sampleRate;
  }

  getLevels(): Levels {
    return this.meter.read();
  }

  setMonitor(on: boolean): void {
    this.monitor.gain.setTargetAtTime(on ? 1 : 0, this.context.currentTime, 0.01);
  }

  pause(): void {
    this.capture.port.postMessage({ type: 'pause' } satisfies CaptureMessage);
  }

  resume(): void {
    this.capture.port.postMessage({ type: 'resume' } satisfies CaptureMessage);
  }

  /** Collects the last samples and lets go of the microphone. */
  async finish(): Promise<Recording> {
    const inputLatency = (this.stream.getAudioTracks()[0]?.getSettings() as { latency?: number } | undefined)?.latency ?? 0;
    await new Promise<void>((resolve) => {
      this.onFinished = resolve;
      this.capture.port.postMessage({ type: 'finish' } satisfies CaptureMessage);
      // If the audio thread is gone, keep what has arrived.
      setTimeout(resolve, 1000);
    });
    this.source.disconnect();
    this.monitor.disconnect();
    for (const track of this.stream.getTracks()) track.stop();
    return { file: this.wav.finish(), seconds: this.seconds, startTime: this.startTime ?? 0, inputLatency };
  }
}
