import { clipEnd, hasSound, type Clip } from '@/core/timeline/timeline';
import { micros, microsToSeconds, secondsToMicros, type Micros } from '@/core/time/micros';
import type { TrackMix } from '@/core/timeline/mix';
import { chainLatency, isHeard, type EffectSettings } from '@/core/dsp/EffectChain';
import { MASTER, type Effect } from '@/core/timeline/effects';
import { ClipStream } from './ClipStream';
import { LevelMeter, type Levels } from './LevelMeter';
import { NoSoundError, type AudioReader } from './openAudio';
import { loadWorklet } from './worklet/loadWorklet';
import { EFFECTS_PROCESSOR, type EffectsMessage, type EffectsOptions } from './worklet/protocol';

export type PlaybackStatus = 'stopped' | 'starting' | 'playing';

export interface PlaybackEvents {
  onStatus(status: PlaybackStatus): void;
  /** A clip that cannot be heard. Playback goes on without it. */
  onClipError(clip: Clip, error: unknown): void;
}

/** How far ahead sound is decoded. Browsers slow timers down to one a second in background tabs. */
const LOOKAHEAD_SECONDS = 3;
const START_DELAY_SECONDS = 0.06;
const FADE_SECONDS = 0.008;
/** Properties of a clip that change what is seen and not what is heard. */
const SEEN_ONLY = new Set(['picture', 'look', 'text', 'transition', 'enter', 'leave']);
const hearable = (name: string, value: unknown) =>
  SEEN_ONLY.has(name) ? undefined : name === 'keys' ? (value as Clip['keys']).filter((key) => key.property === 'gain') : value;

interface Session {
  /** Time on the audio clock at which `from` is heard, always on a whole sample. */
  startTime: number;
  from: Micros;
  output: GainNode;
  /** Where the tracks come together, before the effects on the whole mix. */
  input: AudioNode;
  plan: EffectPlan;
  effects: Map<string, AudioWorkletNode>;
  tracks: Map<string, TrackChannel>;
  streams: Set<ClipStream>;
  sources: Set<AudioBufferSourceNode>;
  stopped: boolean;
}

/** Which effects run and how late they make the sound. Playback restarts when this changes. */
interface EffectPlan {
  /** By track. A track without an entry goes straight to the mix. */
  waits: Map<string, number>;
  /** In samples. */
  latency: number;
  key: string;
}

/** Where the clips of one track come together. */
interface TrackChannel {
  /** Where clips connect. */
  entry: AudioNode | undefined;
  gain: GainNode;
  panner: StereoPannerNode;
}

/** How quickly volume and pan follow a slider. Fast enough to feel direct, slow enough not to crackle. */
const MIX_SMOOTHING_SECONDS = 0.015;

/**
 * Plays the timeline through Web Audio.
 *
 * The audio clock is the only clock. The playhead asks where the sound is, never the other way round,
 * so picture and sound cannot drift apart. Sound is decoded a few seconds ahead and handed to the
 * browser with exact start times, so a busy page does not interrupt it.
 *
 * This class knows nothing about React or stores.
 */
export class PlaybackEngine {
  private context: AudioContext | undefined;
  /** Everything on the timeline, as it was handed in. */
  private shown: readonly Clip[] = [];
  /** The clips that can be heard. */
  private clips: readonly Clip[] = [];
  private mix: ReadonlyMap<string, TrackMix> = new Map();
  private effects: readonly Effect[] = [];
  private trackIds: readonly string[] = [];
  private meter: LevelMeter | undefined;
  private duration = micros(0);
  private position = micros(0);
  private session: Session | undefined;
  private endTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly readers = new Map<string, Promise<AudioReader>>();
  private readonly openReader: (assetId: string) => Promise<AudioReader>;
  private readonly events: PlaybackEvents;

  constructor(openReader: (assetId: string) => Promise<AudioReader>, events: PlaybackEvents) {
    this.openReader = openReader;
    this.events = events;
  }

  /** Replaces what is on the timeline. If it is playing, it carries on from the same place. */
  setClips(clips: readonly Clip[]): void {
    if (clips === this.shown) return;
    this.shown = clips;
    const heard = clips.filter(hasSound);
    // Clips without sound count too: the picture may go on after the last sound.
    this.duration = micros(clips.reduce((end, clip) => Math.max(end, clipEnd(clip)), 0));
    // Saving anything gives new objects. Only a real difference is worth interrupting the sound for.
    const sound = (list: readonly Clip[]) => JSON.stringify(list, hearable);
    if (sound(heard) === sound(this.clips)) {
      if (!this.session) this.position = this.clamp(this.position);
      return;
    }
    this.clips = heard;
    const used = new Set(heard.map((clip) => clip.assetId));
    for (const id of this.readers.keys()) if (!used.has(id)) this.closeReader(id);

    if (this.session) void this.restart(this.getPosition());
    else this.position = this.clamp(this.position);
  }

  /** Changes effects. Moving a slider is heard at once. Adding or removing one restarts the sound where it is. */
  setEffects(effects: readonly Effect[], trackIds: readonly string[]): void {
    this.effects = effects;
    this.trackIds = trackIds;
    const { session, context } = this;
    if (!session || !context) return;
    if (this.planEffects(context.sampleRate).key !== session.plan.key) {
      void this.restart(this.getPosition());
      return;
    }
    for (const [targetId, node] of session.effects) node.port.postMessage({ type: 'update', effects: this.effectsOn(targetId) } satisfies EffectsMessage);
  }

  /** Whether there is nothing left to play from here. */
  isAtEnd(): boolean {
    return this.getPosition() >= this.duration;
  }

  /** How loud the sound is right now. Undefined before anything was played. */
  getLevels(): Levels | undefined {
    return this.session ? this.meter?.read() : undefined;
  }

  /** For recording along: when a moment on the audio clock is heard, and where the timeline is then. */
  positionAt(contextTime: number): number | undefined {
    const { session, context } = this;
    if (!session || !context || !Number.isFinite(session.startTime)) return undefined;
    return session.from + (contextTime - (context.outputLatency || 0) - session.plan.latency / context.sampleRate - session.startTime) * 1e6;
  }

  private effectsOn(targetId: string): EffectSettings[] {
    return this.effects.filter((effect) => effect.targetId === targetId).map(({ id, type, enabled, params }) => ({ id, type, enabled, params }));
  }

  private planEffects(sampleRate: number): EffectPlan {
    const latencies = this.trackIds.map((id) => ({ id, latency: chainLatency(this.effectsOn(id), sampleRate), used: this.effectsOn(id).some(isHeard) }));
    const latest = Math.max(0, ...latencies.map(({ latency }) => latency));
    // Every track waits for the slowest one, so they stay together.
    const waits = new Map(latencies.filter(({ latency, used }) => used || latency < latest).map(({ id, latency }) => [id, latest - latency]));
    const master = this.effectsOn(MASTER);
    if (master.some(isHeard)) waits.set(MASTER, 0);
    const latency = latest + chainLatency(master, sampleRate);
    return { waits, latency, key: JSON.stringify([[...waits], latency]) };
  }

  /** The effects of a track as one node, or undefined when the sound can go straight on. */
  private effectsNode(targetId: string, session: Session, context: AudioContext): AudioWorkletNode | undefined {
    const wait = session.plan.waits.get(targetId);
    if (wait === undefined) return undefined;
    const node = new AudioWorkletNode(context, EFFECTS_PROCESSOR, {
      outputChannelCount: [2],
      channelCount: 2,
      channelCountMode: 'explicit',
      processorOptions: { effects: this.effectsOn(targetId), wait } satisfies EffectsOptions,
    });
    session.effects.set(targetId, node);
    return node;
  }

  /** Changes volume, pan, mute and solo without interrupting playback. */
  setMix(mix: ReadonlyMap<string, TrackMix>): void {
    this.mix = mix;
    const { session, context } = this;
    if (!session || !context) return;
    for (const [trackId, { gain, panner }] of session.tracks) {
      const target = this.mixOf(trackId);
      gain.gain.setTargetAtTime(target.gain, context.currentTime, MIX_SMOOTHING_SECONDS);
      panner.pan.setTargetAtTime(target.pan, context.currentTime, MIX_SMOOTHING_SECONDS);
    }
  }

  private mixOf(trackId: string): TrackMix {
    return this.mix.get(trackId) ?? { gain: 1, pan: 0 };
  }

  private channelFor(trackId: string, session: Session, context: AudioContext): AudioNode {
    let channel = session.tracks.get(trackId);
    if (!channel) {
      const { gain, pan } = this.mixOf(trackId);
      channel = {
        entry: undefined,
        gain: new GainNode(context, { gain }),
        // Always stereo, so that mono sounds in the middle are not turned down.
        panner: new StereoPannerNode(context, { pan, channelCount: 2, channelCountMode: 'explicit' }),
      };
      channel.gain.connect(channel.panner).connect(session.input);
      const effects = this.effectsNode(trackId, session, context);
      effects?.connect(channel.gain);
      channel.entry = effects ?? channel.gain;
      session.tracks.set(trackId, channel);
    }
    return channel.entry ?? channel.gain;
  }

  /** What is being heard right now, allowing for the delay of speakers and headphones. */
  getPosition(): Micros {
    const { session, context } = this;
    if (!session || !context || !Number.isFinite(session.startTime)) return this.position;
    const elapsed = context.currentTime - (context.outputLatency || 0) - session.plan.latency / context.sampleRate - session.startTime;
    return this.clamp(micros(session.from + Math.max(0, secondsToMicros(elapsed))));
  }

  async play(): Promise<void> {
    if (this.session || this.duration === 0) return;
    await this.restart(this.position >= this.duration ? micros(0) : this.position);
  }

  pause(): void {
    if (!this.session) return;
    this.position = this.getPosition();
    this.stopSession();
    this.events.onStatus('stopped');
  }

  seek(position: Micros): void {
    if (this.session) void this.restart(this.clamp(position));
    else this.position = this.clamp(position);
  }

  /** Stops and lets go of files and the sound device. The engine can be used again afterwards. */
  dispose(): void {
    this.pause();
    for (const id of [...this.readers.keys()]) this.closeReader(id);
    void this.context?.close();
    this.context = undefined;
    this.meter = undefined;
  }

  private clamp(position: Micros): Micros {
    return micros(Math.max(0, Math.min(position, this.duration)));
  }

  private async restart(from: Micros): Promise<void> {
    this.stopSession();
    this.position = from;
    if (from >= this.duration) {
      this.events.onStatus('stopped');
      return;
    }
    const context = this.getContext();
    const output = new GainNode(context, { gain: 0 });
    output.connect(context.destination);
    this.meter ??= new LevelMeter(context);
    this.meter.listenTo(output);
    const plan = this.planEffects(context.sampleRate);
    const session: Session = { startTime: Infinity, from, output, input: output, plan, effects: new Map(), tracks: new Map(), streams: new Set(), sources: new Set(), stopped: false };
    this.session = session;
    this.events.onStatus('starting');

    // Must be asked for right away: browsers only allow sound in direct response to a click or key.
    const resumed = context.resume();
    const worklet = plan.waits.size > 0 ? loadWorklet(context) : undefined;
    const heard = this.clips.filter((clip) => clipEnd(clip) > from);
    const opening = heard.map((clip) => this.openClip(clip, session));
    // Have the first sound ready before starting the clock, or its beginning would be cut off.
    const first = opening.filter((_, index) => (heard[index] as Clip).start <= from);
    await Promise.all([resumed, worklet, ...first.map(async (clip) => (await clip)?.primed)]);
    if (session.stopped) return;

    const master = this.effectsNode(MASTER, session, context);
    if (master) {
      master.connect(output);
      session.input = master;
    }
    // Every track exists from the start, so that echoes keep ringing between clips.
    for (const id of plan.waits.keys()) if (id !== MASTER) this.channelFor(id, session, context);
    session.startTime = Math.ceil((context.currentTime + START_DELAY_SECONDS) * context.sampleRate) / context.sampleRate;
    const audible = session.startTime + plan.latency / context.sampleRate;
    output.gain.setValueAtTime(0, audible);
    output.gain.linearRampToValueAtTime(1, audible + FADE_SECONDS);
    this.events.onStatus('playing');
    this.watchForEnd(session, context);
    for (const [index, clip] of heard.entries()) void this.schedule(clip, opening[index], session, context);
  }

  /** Opens a clip once its turn is near, and decodes its first block. */
  private async openClip(clip: Clip, session: Session) {
    const secondsAway = microsToSeconds(micros(clip.start - session.from));
    if (secondsAway > 0) await this.waitUntil(session, () => session.startTime + secondsAway - LOOKAHEAD_SECONDS);
    if (session.stopped) return undefined;
    try {
      const reader = await this.getReader(clip.assetId as string);
      const { sampleRate } = this.getContext();
      const { first, end } = frameSpan(clip, session.from, sampleRate);
      const offset = (session.from - clip.start) / 1e6 + first / sampleRate;
      const stream = new ClipStream(reader, clip, offset, end - first, sampleRate);
      if (session.stopped) return undefined;
      session.streams.add(stream);
      const primed = stream.next();
      // Reported when it is used. This keeps the browser from calling it unhandled until then.
      primed.catch(() => undefined);
      return { stream, primed: primed.catch(() => undefined), first: primed };
    } catch (error) {
      if (!session.stopped && !(error instanceof NoSoundError)) this.events.onClipError(clip, error);
      return undefined;
    }
  }

  private async schedule(
    clip: Clip,
    opening: ReturnType<PlaybackEngine['openClip']> | undefined,
    session: Session,
    context: AudioContext,
  ): Promise<void> {
    const opened = await opening;
    if (!opened || session.stopped) return;
    const { sampleRate } = context;
    let frame = Math.round(session.startTime * sampleRate) + frameSpan(clip, session.from, sampleRate).first;
    try {
      for (let block = await opened.first; block && !session.stopped; block = await opened.stream.next()) {
        this.scheduleBlock(block, frame, this.channelFor(clip.trackId, session, context), session, context);
        frame += block[0]?.length ?? 0;
        await this.waitUntil(session, () => frame / sampleRate - LOOKAHEAD_SECONDS);
      }
    } catch (error) {
      if (!session.stopped) this.events.onClipError(clip, error);
    } finally {
      session.streams.delete(opened.stream);
      void opened.stream.cancel().catch(() => undefined);
    }
  }

  private scheduleBlock(block: Float32Array[], frame: number, destination: AudioNode, session: Session, context: AudioContext) {
    const { sampleRate } = context;
    const frames = block[0]?.length ?? 0;
    // If decoding fell behind, skip what should already have been heard and stay in time.
    const late = Math.max(0, Math.ceil(context.currentTime * sampleRate) - frame);
    if (frames === 0 || session.stopped || late >= frames) return;
    const buffer = context.createBuffer(block.length, frames, sampleRate);
    block.forEach((data, channel) => buffer.copyToChannel(data as Float32Array<ArrayBuffer>, channel));
    const source = new AudioBufferSourceNode(context, { buffer });
    source.connect(destination);
    source.onended = () => {
      source.disconnect();
      session.sources.delete(source);
    };
    session.sources.add(source);
    source.start((frame + late) / sampleRate, late / sampleRate);
  }

  /** Waits for the audio clock to reach a time, checking as often as needed and stopping with the session. */
  private async waitUntil(session: Session, time: () => number): Promise<void> {
    while (!session.stopped) {
      const wait = time() - (this.context?.currentTime ?? 0);
      if (wait <= 0) return;
      await new Promise((resolve) => setTimeout(resolve, Math.min(200, Math.max(10, wait * 1000))));
    }
  }

  private watchForEnd(session: Session, context: AudioContext) {
    const check = () => {
      if (session.stopped) return;
      const left = microsToSeconds(micros(this.duration - this.getPosition()));
      if (left <= 0) {
        this.position = this.duration;
        this.stopSession();
        this.events.onStatus('stopped');
      } else if (context.state !== 'running') {
        // The system took the sound device away, for example for a phone call.
        this.pause();
      } else {
        this.endTimer = setTimeout(check, Math.min(250, Math.max(5, left * 1000)));
      }
    };
    check();
  }

  private stopSession() {
    const { session, context } = this;
    if (!session) return;
    this.session = undefined;
    session.stopped = true;
    clearTimeout(this.endTimer);
    for (const stream of session.streams) void stream.cancel().catch(() => undefined);
    if (!context) return;
    // A very short fade instead of a click.
    const now = context.currentTime;
    session.output.gain.cancelScheduledValues(now);
    session.output.gain.setTargetAtTime(0, now, FADE_SECONDS / 3);
    for (const source of session.sources) source.stop(now + FADE_SECONDS * 2);
    setTimeout(() => {
      session.output.disconnect();
      for (const node of session.effects.values()) {
        node.port.postMessage({ type: 'stop' } satisfies EffectsMessage);
        node.disconnect();
      }
    }, 200);
  }

  /** Shared with the recorder, so that recordings and playback run on the same clock. */
  getContext(): AudioContext {
    this.context ??= new AudioContext({ latencyHint: 'interactive' });
    return this.context;
  }

  private getReader(assetId: string): Promise<AudioReader> {
    let reader = this.readers.get(assetId);
    if (!reader) {
      reader = this.openReader(assetId);
      this.readers.set(assetId, reader);
      // Do not remember a failure: the file may be back next time.
      reader.catch(() => this.readers.delete(assetId));
    }
    return reader;
  }

  private closeReader(id: string) {
    const reader = this.readers.get(id);
    this.readers.delete(id);
    reader?.then((r) => r.close()).catch(() => undefined);
  }
}

/**
 * Which samples a clip fills, counted from `from`. Both ends are rounded from their own time and never from
 * a length, so clips that touch on the timeline meet on exactly the same sample.
 */
function frameSpan(clip: Clip, from: Micros, sampleRate: number) {
  const frameAt = (time: number) => Math.max(0, Math.round(((time - from) / 1e6) * sampleRate));
  return { first: frameAt(clip.start), end: frameAt(clipEnd(clip)) };
}
