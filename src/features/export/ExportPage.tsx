import { Check, Download, FolderPlus, TriangleAlert, Upload, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { buttonClass } from '@/components/ui/buttonStyles';
import { cx } from '@/components/ui/cx';
import { Field, NumberField } from '@/components/ui/Field';
import { EXPORT_FORMATS, estimateSize, exportFormat, exportSampleRate, qualityFor, type AudioExportSettings } from '@/core/audio/exportFormats';
import { gainToDb } from '@/core/dsp/types';
import type { Project } from '@/core/project/schema';
import type { ExportScope } from '@/core/timeline/exportParts';
import { hasSound, timelineDuration } from '@/core/timeline/timeline';
import { shownTracks } from '@/core/timeline/tracks';
import { formatTimecode } from '@/core/time/format';
import { micros, secondsToMicros } from '@/core/time/micros';
import { formatBytes } from '@/features/media/formatMedia';
import { PlannedFeatures } from '@/features/workspaces/PlannedFeatures';
import { workspacePath, type Workspace } from '@/features/workspaces/registry';
import { nativeFormats } from '@/services/audio/requestExport';
import { useEditorStore } from '@/stores/editorStore';
import { errorMessage } from '@/stores/errorMessage';
import { useExportStore, type ExportItem } from '@/stores/exportStore';
import { notify } from '@/stores/notificationStore';
import { useProjectStore } from '@/stores/projectStore';

export function ExportPage({ workspace, project }: { workspace: Workspace; project: Project | undefined }) {
  const { name, summary, icon: Icon, planned } = workspace;
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:py-10">
      <h1 className="font-wide flex items-center gap-3 text-2xl">
        <Icon size={24} aria-hidden="true" /> {name}
      </h1>
      <p className="mt-2 text-muted">{summary}</p>
      {project ? <AudioExport key={project.id} project={project} /> : <NoProject />}
      <h2 className="mt-10 border-t border-line pt-6 text-base font-semibold">Not built yet</h2>
      <div className="mt-4">
        <PlannedFeatures groups={planned} />
      </div>
      <p className="mt-8 text-[13px] text-muted">
        MP3 files are made with LAME and FLAC files with libFLAC.{' '}
        <a href="/licenses.txt" target="_blank" rel="noreferrer" className="underline">
          Open-source licenses
        </a>
      </p>
    </div>
  );
}

function NoProject() {
  return (
    <div className="mt-8">
      <p className="mb-4">Open a project to export its sound.</p>
      <Link to="/projects" className={buttonClass('primary')}>
        See all projects
      </Link>
    </div>
  );
}

const MIN_SECONDS = 0.01;

function AudioExport({ project }: { project: Project }) {
  const end = timelineDuration(project);
  const [settings, setSettings] = useState<AudioExportSettings>(project.exportSettings.audio);
  const [scope, setScope] = useState('mix');
  // A stretch of time selected in the editor is probably what should be exported.
  const [part, setPart] = useState(() => {
    const range = useEditorStore.getState().range;
    return range && range.start < end ? { start: range.start, end: Math.min(range.end, end) } : undefined;
  });
  const [native, setNative] = useState({ m4a: false, ogg: false });
  const { busy, items } = useExportStore();
  const tracks = shownTracks(project).filter((track) => project.clips.some((clip) => clip.trackId === track.id && hasSound(clip)));
  const { sampleRate } = project.settings;

  useEffect(() => {
    void nativeFormats(sampleRate).then(setNative, () => undefined);
  }, [sampleRate]);

  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [busy]);

  if (end === 0) {
    return (
      <div className="mt-8">
        <p className="mb-4">There is nothing on the timeline yet. Add sounds in Audio Studio first.</p>
        <Link to={workspacePath('audio', project.id)} className={buttonClass('primary')}>
          Open Audio Studio
        </Link>
      </div>
    );
  }

  const change = (next: Partial<AudioExportSettings>) => setSettings((current) => ({ ...current, ...next }));
  const formats = EXPORT_FORMATS.filter(({ id }) => (id !== 'm4a' && id !== 'ogg') || native[id]);
  // Another browser may have saved a format that this one cannot make.
  const format = formats.find(({ id }) => id === settings.format) ?? exportFormat(native[settings.format as 'm4a'] === false ? 'wav' : settings.format);
  const chosen = { ...settings, format: format.id, quality: qualityFor(format, settings.quality) };
  const range = part ?? { start: 0, end };
  const seconds = (range.end - range.start) / 1e6;
  const rate = exportSampleRate(format, sampleRate);
  const files = scope === 'tracks' ? tracks.length : 1;

  async function start() {
    const what: ExportScope = scope === 'mix' || scope === 'tracks' ? scope : { trackId: scope };
    try {
      const running = useExportStore.getState().start({ project, scope: what, range, settings: chosen });
      await useProjectStore.getState().updateExportSettings(project.id, { ...project.exportSettings, audio: chosen });
      await running;
    } catch (error) {
      notify({ tone: 'error', title: 'The export didn’t start', detail: errorMessage(error) });
    }
  }

  return (
    <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
      <form
        aria-label="Audio export"
        className="grid content-start gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          void start();
        }}
      >
        <h2 className="text-base font-semibold">Audio</h2>
        <fieldset>
          <legend className="mb-1.5 text-[13px] text-muted">Format</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {formats.map(({ id, label, hint, initial }) => (
              <label
                key={id}
                className="flex cursor-pointer gap-2.5 rounded-md border border-line bg-raised/50 p-3 has-checked:border-video has-focus-visible:outline-2 has-focus-visible:outline-video"
              >
                <input type="radio" name="format" className="mt-0.5 size-4 accent-video" checked={format.id === id} onChange={() => change({ format: id, quality: initial })} />
                <span>
                  <span className="font-medium">{label}</span>
                  <span className="block text-[13px] text-muted">{hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Quality">
            {(props) => (
              <select {...props} className="field" value={chosen.quality} onChange={(event) => change({ quality: Number(event.target.value) })}>
                {format.qualities.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Channels">
            {(props) => (
              <select {...props} className="field" value={settings.channels} onChange={(event) => change({ channels: event.target.value === '1' ? 1 : 2 })}>
                <option value={2}>Stereo</option>
                <option value={1}>Mono</option>
              </select>
            )}
          </Field>
          <Field label="What to export">
            {(props) => (
              <select {...props} className="field" value={scope} onChange={(event) => setScope(event.target.value)}>
                <option value="mix">Full mix</option>
                {tracks.length > 1 && <option value="tracks">Every track as its own file</option>}
                {tracks.map((track) => (
                  <option key={track.id} value={track.id}>
                    Only {track.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="How much">
            {(props) => (
              <select {...props} className="field" value={part ? 'part' : 'all'} onChange={(event) => setPart(event.target.value === 'part' ? { start: micros(0), end } : undefined)}>
                <option value="all">Whole project</option>
                <option value="part">Only a part</option>
              </select>
            )}
          </Field>
          {part && (
            <>
              <NumberField
                decimal
                label="From (seconds)"
                value={part.start / 1e6}
                validate={(value) => (value >= 0 && value <= part.end / 1e6 - MIN_SECONDS ? undefined : 'Enter a time before the end.')}
                onCommit={(value) => setPart({ ...part, start: secondsToMicros(value) })}
              />
              <NumberField
                decimal
                label="To (seconds)"
                value={part.end / 1e6}
                validate={(value) => (value >= part.start / 1e6 + MIN_SECONDS && value <= end / 1e6 ? undefined : `Enter a time after the start, up to ${end / 1e6}.`)}
                onCommit={(value) => setPart({ ...part, end: secondsToMicros(value) })}
              />
            </>
          )}
        </div>
        <Field label="Artist (optional, saved in the file)">
          {(props) => <input {...props} className="field" maxLength={200} value={settings.artist} onChange={(event) => change({ artist: event.target.value })} />}
        </Field>
        <label className="flex cursor-pointer items-start gap-2.5">
          <input type="checkbox" className="mt-0.5 size-4 accent-video" checked={settings.normalize} onChange={(event) => change({ normalize: event.target.checked })} />
          <span>
            Normalize
            <span className="block text-[13px] text-muted">Makes the file as loud as it can be without clipping</span>
          </span>
        </label>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-line pt-5">
          <button type="submit" disabled={busy} className={buttonClass('primary')}>
            <Upload size={16} aria-hidden="true" /> {files > 1 ? `Export ${files} files` : `Export ${format.label}`}
          </button>
          <p className="text-[13px] text-muted tabular-nums">
            {formatTimecode(micros(Math.round(range.end - range.start)), 1)}, about {formatBytes(estimateSize(chosen, seconds, sampleRate) * files)}, {rate / 1000} kHz
          </p>
        </div>
      </form>
      <Results items={items.filter((item) => item.projectId === project.id)} busy={busy} />
    </div>
  );
}

function Results({ items, busy }: { items: ExportItem[]; busy: boolean }) {
  const { cancel, clear } = useExportStore();
  return (
    <section aria-label="Exported files">
      <div className="mb-3 flex h-8 items-center justify-between">
        <h2 className="text-base font-semibold">Files</h2>
        {busy ? (
          <button type="button" className={buttonClass('secondary', 'md', 'h-8 px-2.5')} onClick={cancel}>
            <X size={15} aria-hidden="true" /> Cancel export
          </button>
        ) : (
          items.length > 0 && (
            <button type="button" className={buttonClass('ghost', 'md', 'h-8 px-2.5')} onClick={clear}>
              Clear
            </button>
          )
        )}
      </div>
      {items.length === 0 && <p className="text-muted">Your exported files show here. You can keep working in another workspace during an export.</p>}
      <ul className="grid gap-2">
        {items.map((item) => (
          <Result key={item.id} item={item} />
        ))}
      </ul>
    </section>
  );
}

function Result({ item }: { item: ExportItem }) {
  const { save, addToProject } = useExportStore();
  const [adding, setAdding] = useState(false);
  const { status, file, peak = 0 } = item;
  const tooLoud = status === 'done' && peak > 1 && item.settings.quality !== 32;
  async function add() {
    setAdding(true);
    try {
      await addToProject(item.id);
    } catch (error) {
      notify({ tone: 'error', title: 'The file wasn’t added', detail: errorMessage(error) });
    } finally {
      setAdding(false);
    }
  }
  return (
    <li className="rounded-md border border-line bg-raised/50 p-3">
      <p className="font-medium break-words">{item.fileName}</p>
      <p role="status" className={cx('text-[13px] tabular-nums', status === 'failed' ? 'text-danger' : 'text-muted')}>
        {status === 'waiting' && 'Waiting'}
        {status === 'working' && `Exporting ${Math.round(item.progress * 100)}%`}
        {status === 'cancelled' && 'Cancelled'}
        {status === 'failed' && item.message}
        {status === 'done' && file && `Done, ${formatBytes(file.size)}, peak ${gainToDb(peak).toFixed(1)} dB`}
      </p>
      {status === 'working' && <progress aria-label={`Exporting ${item.fileName}`} className="mt-2 h-1.5 w-full accent-video" value={item.progress} />}
      {tooLoud && (
        <p className="mt-2 flex gap-2 text-[13px]">
          <TriangleAlert size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-danger" />
          The mix was too loud, so its peaks were cut off. Turn on Normalize, or add a limiter to the whole mix.
        </p>
      )}
      {status === 'done' && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          <button type="button" className={buttonClass('secondary', 'md', 'h-8 px-2.5')} onClick={() => save(item.id)}>
            <Download size={15} aria-hidden="true" /> Save file
          </button>
          <button type="button" disabled={adding || item.added} className={buttonClass('ghost', 'md', 'h-8 px-2.5')} onClick={() => void add()}>
            {item.added ? <Check size={15} aria-hidden="true" /> : <FolderPlus size={15} aria-hidden="true" />}
            {item.added ? 'In project media' : adding ? 'Adding…' : 'Add to project media'}
          </button>
        </div>
      )}
    </li>
  );
}
