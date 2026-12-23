import { create } from 'zustand';
import { placeRecording } from '@/core/timeline/edit';
import { micros, secondsToMicros, type Micros } from '@/core/time/micros';
import { microphoneProblem, Recorder } from '@/services/audio/Recorder';
import type { Levels } from '@/services/audio/LevelMeter';
import { useEditorStore } from './editorStore';
import { errorMessage } from './errorMessage';
import { useMediaStore } from './mediaStore';
import { notify } from './notificationStore';
import { engine, usePlaybackStore } from './playbackStore';
import { useProjectStore } from './projectStore';

export interface RecordingOptions {
  deviceId: string | undefined;
  channels: 1 | 2;
  /** Hear the microphone while recording. */
  monitor: boolean;
  /** Play the project while recording. */
  playAlong: boolean;
}

interface RecordingState {
  status: 'idle' | 'starting' | 'recording' | 'paused' | 'saving';
  devices: MediaDeviceInfo[];
  options: RecordingOptions;
  setOptions(options: Partial<RecordingOptions>): void;
  refreshDevices(): Promise<void>;
  start(projectId: string): Promise<void>;
  pause(): void;
  resume(): void;
  /** Saves the recording to the library and puts it on the timeline. */
  stop(): Promise<void>;
  getSeconds(): number;
  getLevels(): Levels | undefined;
}

export const useRecordingStore = create<RecordingState>()((set, get) => {
  let recorder: Recorder | undefined;
  let session: { projectId: string; from: Micros; trackId: string | undefined; heardAt: ((time: number) => number | undefined) | undefined } | undefined;

  return {
    status: 'idle',
    devices: [],
    options: { deviceId: undefined, channels: 1, monitor: false, playAlong: true },
    setOptions(options) {
      set((state) => ({ options: { ...state.options, ...options } }));
      if (options.monitor !== undefined) recorder?.setMonitor(options.monitor);
    },
    async refreshDevices() {
      const devices = (await navigator.mediaDevices?.enumerateDevices().catch(() => [])) ?? [];
      // Before the first permission, browsers give no names or ids.
      set({ devices: devices.filter((device) => device.kind === 'audioinput' && device.deviceId) });
    },
    async start(projectId) {
      if (get().status !== 'idle') return;
      set({ status: 'starting' });
      const playback = usePlaybackStore.getState();
      playback.pause();
      const { options } = get();
      try {
        recorder = await Recorder.open(engine.getContext(), options, () => {
          notify({ tone: 'error', title: 'The microphone was disconnected', detail: 'What was recorded so far is kept.' });
          void get().stop();
        });
        void get().refreshDevices();
        session = { projectId, from: playback.getPosition(), trackId: useEditorStore.getState().trackId, heardAt: undefined };
        set({ status: 'recording' });
        // At the end there is nothing to play along with, and playing would start over.
        if (options.playAlong && !engine.isAtEnd()) await playback.play();
        if (usePlaybackStore.getState().status === 'playing') {
          // Kept from now, because playback may end before the recording does.
          const [time, position] = [engine.getContext().currentTime, engine.positionAt(engine.getContext().currentTime)];
          if (position !== undefined) session.heardAt = (at) => position + (at - time) * 1e6;
        }
      } catch (error) {
        notify({ tone: 'error', title: 'Recording didn’t start', detail: microphoneProblem(error) });
        if (recorder) await recorder.finish().catch(() => undefined);
        recorder = undefined;
        set({ status: 'idle' });
      }
    },
    pause() {
      if (get().status !== 'recording') return;
      recorder?.pause();
      usePlaybackStore.getState().pause();
      set({ status: 'paused' });
    },
    resume() {
      if (get().status !== 'paused') return;
      const active = recorder;
      const continueRecording = () => {
        active?.resume();
        set({ status: 'recording' });
      };
      if (!session?.heardAt || engine.isAtEnd()) return continueRecording();
      // The project takes a moment to start. Recording waits for it, so the two stay together.
      const from = engine.getPosition();
      const wait = () => {
        if (get().status !== 'paused') return;
        if (engine.getPosition() > from || usePlaybackStore.getState().status === 'stopped') continueRecording();
        else setTimeout(wait, 4);
      };
      engine.play().then(wait, continueRecording);
    },
    async stop() {
      const [active, target] = [recorder, session];
      if (!active || !target || !['recording', 'paused'].includes(get().status)) return;
      set({ status: 'saving' });
      try {
        const recording = await active.finish();
        usePlaybackStore.getState().pause();
        // Someone playing along hears the project late and is recorded late. Both are taken off here.
        const heard = target.heardAt?.(recording.startTime - recording.inputLatency);
        const early = heard === undefined ? 0 : Math.max(0, target.from - heard);
        const start = heard === undefined ? target.from : Math.max(target.from, heard);
        if (recording.seconds - early / 1e6 < 0.05) throw new Error('Nothing was recorded.');
        const stamp = new Date().toLocaleString('sv').replaceAll(':', '.');
        const file = new File([recording.file], `Recording ${stamp}.wav`, { type: 'audio/wav' });
        let saved = false;
        await useMediaStore.getState().importFiles([file], async (item) => {
          const projects = useProjectStore.getState();
          await projects.addMedia(target.projectId, [item]);
          let selected: string | undefined;
          await projects.edit(target.projectId, 'Record', (project) => {
            const result = placeRecording(project, item.id, micros(start), micros(early), target.trackId);
            selected = result.selectClip;
            return result.project;
          });
          const { current } = useProjectStore.getState();
          const clip = current.status === 'ready' ? current.project.clips.find((c) => c.id === selected) : undefined;
          useEditorStore.getState().selectClip(selected, clip?.trackId);
          saved = true;
        });
        if (saved) usePlaybackStore.getState().seek(micros(start + secondsToMicros(recording.seconds) - early));
      } catch (error) {
        notify({ tone: 'error', title: 'The recording wasn’t saved', detail: errorMessage(error) });
      } finally {
        recorder = undefined;
        session = undefined;
        set({ status: 'idle' });
      }
    },
    getSeconds: () => recorder?.seconds ?? 0,
    getLevels: () => recorder?.getLevels(),
  };
});
