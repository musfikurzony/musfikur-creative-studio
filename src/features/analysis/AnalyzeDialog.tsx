import { ChartSpline } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { buttonClass } from '@/components/ui/buttonStyles';
import { Modal } from '@/components/ui/Modal';
import type { SoundAnalysis } from '@/core/audio/analysis';
import type { Project } from '@/core/project/schema';
import type { EditTarget } from '@/core/timeline/edit';
import { formatTimecode } from '@/core/time/format';
import { micros, secondsToMicros } from '@/core/time/micros';
import { targetIn } from '@/features/timeline/editCommands';
import { errorMessage } from '@/stores/errorMessage';
import { useEditorStore } from '@/stores/editorStore';
import { usePlaybackStore } from '@/stores/playbackStore';
import { analyzePart, partOf } from './mixJob';
import { Spectrogram } from './Spectrogram';
import { SpectrumChart } from './SpectrumChart';

/** Measures the selection, or the finished mix when nothing is selected. */
export function AnalyzeButton({ project }: { project: Project }) {
  const [target, setTarget] = useState<{ value: EditTarget | undefined }>();
  const button = useRef<HTMLButtonElement>(null);
  useEditorStore((state) => state.clipId ?? state.range);
  return (
    <>
      <button ref={button} type="button" className={buttonClass('secondary', 'md', 'mt-3 w-full')} onClick={() => setTarget({ value: targetIn(project) })}>
        <ChartSpline size={16} aria-hidden="true" /> {targetIn(project) ? 'Analyze selection' : 'Analyze whole mix'}
      </button>
      <Modal wide open={target !== undefined} onOpenChange={(open) => !open && setTarget(undefined)} title="Sound analysis" returnFocus={button}>
        {target && <Analysis project={project} target={target.value} onClose={() => setTarget(undefined)} />}
      </Modal>
    </>
  );
}

type State = { status: 'working'; progress: number } | { status: 'done'; analysis: SoundAnalysis } | { status: 'failed'; message: string };

function Analysis({ project, target, onClose }: { project: Project; target: EditTarget | undefined; onClose(): void }) {
  const [state, setState] = useState<State>({ status: 'working', progress: 0 });
  const [part] = useState(() => partOf(project, target));
  const { sampleRate } = project.settings;

  useEffect(() => {
    const controller = new AbortController();
    analyzePart(part, sampleRate, (progress) => setState({ status: 'working', progress }), controller.signal).then(
      ({ analysis }) => setState({ status: 'done', analysis }),
      (error: unknown) => !controller.signal.aborted && setState({ status: 'failed', message: errorMessage(error) }),
    );
    return () => controller.abort(new DOMException('Closed', 'AbortError'));
  }, [part, sampleRate]);

  if (state.status === 'failed') return <p role="alert">{state.message}</p>;
  if (state.status === 'working') {
    return (
      <div role="status">
        <p className="mb-2 text-muted">Listening… {Math.round(state.progress * 100)}%</p>
        <progress className="h-1.5 w-full accent-video" value={state.progress} />
      </div>
    );
  }
  const { analysis } = state;
  const jump = (seconds: number) => {
    usePlaybackStore.getState().seek(micros(part.range.start + secondsToMicros(seconds)));
    onClose();
  };
  const timeOf = (seconds: number) => formatTimecode(micros(part.range.start + secondsToMicros(seconds)), 1);
  return (
    <div className="grid gap-5">
      <p className="text-muted">{target ? 'The selected sound, before track effects and volume.' : 'The finished mix, with all effects and volumes.'}</p>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
        <Fact name="Peak" value={decibels(analysis.peak)} />
        <Fact name="Average (RMS)" value={decibels(analysis.rms)} />
        <Fact name="Loudness" value={analysis.loudness === null ? 'Too quiet' : `${analysis.loudness.toFixed(1)} LUFS`} />
        <Fact name="Tempo" value={analysis.tempo === null ? 'No steady beat' : `${analysis.tempo} BPM`} />
      </dl>
      <SpectrumChart spectrum={analysis.spectrum} />
      <Spectrogram data={analysis.spectrogram} columns={analysis.columns} seconds={analysis.seconds} startSeconds={part.range.start / 1e6} />
      <Places
        title={analysis.clipping.count === 0 ? 'No clipping found' : `Clipping in ${analysis.clipping.count} ${analysis.clipping.count === 1 ? 'place' : 'places'}`}
        items={analysis.clipping.times.map((time) => ({ time, label: timeOf(time) }))}
        onSelect={jump}
      />
      <Places
        title={analysis.silences.length === 0 ? 'No pauses found' : `Pauses: ${analysis.silences.length}`}
        items={analysis.silences.map(({ start, end }) => ({ time: start, label: `${timeOf(start)} – ${timeOf(end)}` }))}
        onSelect={jump}
      />
    </div>
  );
}

const decibels = (value: number) => (value < -100 ? 'Silent' : `${value.toFixed(1)} dB`);

function Fact({ name, value }: { name: string; value: string }) {
  return (
    <div>
      <dt className="text-[13px] text-muted">{name}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}

const MAX_PLACES = 12;

function Places({ title, items, onSelect }: { title: string; items: { time: number; label: string }[]; onSelect(seconds: number): void }) {
  return (
    <section>
      <h3 className="font-medium">{title}</h3>
      {items.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {items.slice(0, MAX_PLACES).map(({ time, label }) => (
            <li key={time}>
              <button type="button" title="Go there" className={buttonClass('secondary', 'md', 'h-7 px-2 text-[13px] tabular-nums')} onClick={() => onSelect(time)}>
                {label}
              </button>
            </li>
          ))}
          {items.length > MAX_PLACES && <li className="self-center text-[13px] text-muted">and {items.length - MAX_PLACES} more</li>}
        </ul>
      )}
    </section>
  );
}
