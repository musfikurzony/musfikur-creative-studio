import { Mic, Pause, Play, Square } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { buttonClass } from '@/components/ui/buttonStyles';
import { Field } from '@/components/ui/Field';
import { formatTimecode } from '@/core/time/format';
import { secondsToMicros } from '@/core/time/micros';
import { useRecordingStore } from '@/stores/recordingStore';
import { LevelBar } from './LevelBar';
import { toggleRecording } from './recordShortcut';

const readLevels = () => useRecordingStore.getState().getLevels();

/** In Video Studio it is for speaking along with the picture. Microphone settings, and the recording in progress. */
export function RecordPanel({ projectId, voiceover = false }: { projectId: string; voiceover?: boolean }) {
  const { status, devices, options, setOptions, refreshDevices, pause, resume } = useRecordingStore();
  const clock = useRef<HTMLSpanElement>(null);
  const busy = status !== 'idle';

  useEffect(() => {
    void refreshDevices();
    const media = navigator.mediaDevices as MediaDevices | undefined;
    media?.addEventListener?.('devicechange', refreshDevices);
    return () => media?.removeEventListener?.('devicechange', refreshDevices);
  }, [refreshDevices]);

  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    const timer = setInterval(() => {
      if (clock.current) clock.current.textContent = formatTimecode(secondsToMicros(useRecordingStore.getState().getSeconds()), 1);
    }, 100);
    return () => {
      window.removeEventListener('beforeunload', warn);
      clearInterval(timer);
    };
  }, [busy]);

  return (
    <section aria-label="Record" className="mt-6 border-t border-line pt-4">
      <h3 className="mb-3 font-medium">{voiceover ? 'Voiceover' : 'Record'}</h3>
      {busy ? (
        <div className="grid gap-3">
          <p className="flex items-center gap-2" role="status">
            <span className={`size-2.5 rounded-full ${status === 'recording' ? 'animate-pulse bg-danger' : 'bg-muted'}`} />
            {{ starting: 'Waiting for the microphone…', recording: 'Recording', paused: 'Paused', saving: 'Saving…', idle: '' }[status]}
            <span ref={clock} data-testid="recording-time" className="ml-auto tabular-nums">
              0:00.0
            </span>
          </p>
          <LevelBar label="Microphone level" active={status === 'recording'} read={readLevels} />
          <div className="grid grid-cols-2 gap-1.5">
            <button type="button" disabled={status === 'starting' || status === 'saving'} className={buttonClass()} onClick={status === 'paused' ? resume : pause}>
              {status === 'paused' ? <Play size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}
              {status === 'paused' ? 'Continue' : 'Pause recording'}
            </button>
            <button type="button" disabled={status === 'starting' || status === 'saving'} className={buttonClass('danger')} onClick={() => toggleRecording(projectId)}>
              <Square size={14} aria-hidden="true" /> Stop
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className={buttonClass('secondary', 'md', 'w-full')} onClick={() => toggleRecording(projectId)}>
          <Mic size={16} aria-hidden="true" className="text-danger" /> Record from microphone
        </button>
      )}
      <details className="mt-3 text-[13px]">
        <summary className="cursor-pointer py-1 text-muted">Recording settings</summary>
        <div className="mt-2 grid gap-3">
          {devices.length > 1 && (
            <Field label="Microphone">
              {(props) => (
                <select {...props} className="field" disabled={busy} value={options.deviceId ?? ''} onChange={({ target }) => setOptions({ deviceId: target.value || undefined })}>
                  <option value="">Browser’s default</option>
                  {devices.map((device, index) => (
                    <option key={device.deviceId} value={device.deviceId}>
                      {device.label || `Microphone ${index + 1}`}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}
          <Check label="Stereo" checked={options.channels === 2} disabled={busy} onChange={(stereo) => setOptions({ channels: stereo ? 2 : 1 })} />
          <Check label="Play the project while recording" checked={options.playAlong} disabled={busy} onChange={(playAlong) => setOptions({ playAlong })} />
          <Check label="Hear the microphone (use headphones)" checked={options.monitor} onChange={(monitor) => setOptions({ monitor })} />
        </div>
      </details>
    </section>
  );
}

function Check({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled?: boolean; onChange(checked: boolean): void }) {
  return (
    <label className="flex cursor-pointer items-center gap-2.5">
      <input type="checkbox" className="size-4 accent-video" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
      {label}
    </label>
  );
}
