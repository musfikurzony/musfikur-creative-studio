import { Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import { buttonClass } from '@/components/ui/buttonStyles';
import { Field } from '@/components/ui/Field';
import { EXPORT_FORMATS, estimateSize, exportFormat, exportSampleRate, qualityFor, type AudioExportSettings } from '@/core/audio/exportFormats';
import type { Project } from '@/core/project/schema';
import type { ExportScope } from '@/core/timeline/exportParts';
import { hasSound, timelineDuration } from '@/core/timeline/timeline';
import { shownTracks } from '@/core/timeline/tracks';
import { formatTimecode } from '@/core/time/format';
import { micros } from '@/core/time/micros';
import { formatBytes } from '@/features/media/formatMedia';
import { nativeFormats } from '@/services/audio/requestExport';
import { errorMessage } from '@/stores/errorMessage';
import { useExportStore } from '@/stores/exportStore';
import { notify } from '@/stores/notificationStore';
import { useProjectStore } from '@/stores/projectStore';
import { RangeFields } from './RangeFields';
import { selectedPart } from './selectedPart';

export function AudioExport({ project }: { project: Project }) {
  const end = timelineDuration(project);
  const [settings, setSettings] = useState<AudioExportSettings>(project.exportSettings.audio);
  const [scope, setScope] = useState('mix');
  const [part, setPart] = useState(() => selectedPart(end));
  const [native, setNative] = useState({ m4a: false, ogg: false });
  const busy = useExportStore((state) => state.busy);
  const tracks = shownTracks(project).filter((track) => project.clips.some((clip) => clip.trackId === track.id && hasSound(clip)));
  const { sampleRate } = project.settings;

  useEffect(() => {
    void nativeFormats(sampleRate).then(setNative, () => undefined);
  }, [sampleRate]);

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
      useExportStore.getState().add({ kind: 'audio', project, scope: what, range, settings: chosen });
      await useProjectStore.getState().updateExportSettings(project.id, { ...project.exportSettings, audio: chosen });
    } catch (error) {
      notify({ tone: 'error', title: 'The export didn’t start', detail: errorMessage(error) });
    }
  }

  return (
      <form
        aria-label="Audio export"
        className="grid content-start gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          void start();
        }}
      >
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
          <RangeFields end={end} part={part} onChange={setPart} />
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
          <button type="submit" className={buttonClass('primary')}>
            <Upload size={16} aria-hidden="true" /> {busy ? 'Add to queue' : files > 1 ? `Export ${files} files` : `Export ${format.label}`}
          </button>
          <p className="text-[13px] text-muted tabular-nums">
            {formatTimecode(micros(Math.round(range.end - range.start)), 1)}, about {formatBytes(estimateSize(chosen, seconds, sampleRate) * files)}, {rate / 1000} kHz
          </p>
        </div>
      </form>
  );
}
