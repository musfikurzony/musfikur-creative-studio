import { Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { buttonClass } from '@/components/ui/buttonStyles';
import { SelectField } from '@/components/ui/SelectField';
import type { Project } from '@/core/project/schema';
import { hasPictures } from '@/core/timeline/picture';
import { timelineDuration } from '@/core/timeline/timeline';
import { formatTimecode } from '@/core/time/format';
import { micros } from '@/core/time/micros';
import { estimateVideoSize, sizeName, VIDEO_CONTAINERS, videoSizes, type VideoContainer, type VideoExportSettings } from '@/core/video/exportSettings';
import { formatBytes } from '@/features/media/formatMedia';
import { workspacePath } from '@/features/workspaces/registry';
import { errorMessage } from '@/stores/errorMessage';
import { useExportStore } from '@/stores/exportStore';
import { notify } from '@/stores/notificationStore';
import { useProjectStore } from '@/stores/projectStore';
import { RangeFields } from './RangeFields';
import { selectedPart } from './selectedPart';

const FORMATS: Record<VideoContainer, { label: string; hint: string }> = {
  mp4: { label: 'MP4', hint: 'Plays almost everywhere. Best for YouTube, Facebook, TikTok and phones' },
  webm: { label: 'WebM', hint: 'For websites' },
};
const QUALITIES = [
  ['high', 'High, large file'],
  ['standard', 'Standard'],
  ['small', 'Small file'],
] as const;

export function VideoExport({ project }: { project: Project }) {
  const { settings, exportSettings } = project;
  const end = timelineDuration(project);
  const sizes = videoSizes(settings.canvas);
  const [chosen, setChosen] = useState<VideoExportSettings>(() => ({ container: exportSettings.container, resolution: exportSettings.resolution, quality: exportSettings.quality }));
  const [part, setPart] = useState(() => selectedPart(end));
  /** What this browser can make in the chosen size. Undefined until it is known. */
  const [support, setSupport] = useState<{ key: string; formats: Partial<Record<VideoContainer, string>> }>();
  const busy = useExportStore((state) => state.busy);
  // The canvas may have changed since the size was chosen.
  const size = sizes.find(({ width, height }) => width === chosen.resolution?.width && height === chosen.resolution.height) ?? settings.canvas;
  const { width, height } = size;
  const { num, den } = settings.frameRate;
  const key = `${width}x${height}@${num}/${den}`;

  useEffect(() => {
    let active = true;
    void import('@/services/video/videoSupport')
      .then(({ videoSupport }) => videoSupport({ width, height }, { num, den }))
      .catch(() => ({}))
      .then((formats) => active && setSupport({ key, formats }));
    return () => void (active = false);
  }, [key, width, height, num, den]);

  if (!hasPictures(project)) {
    return (
      <div>
        <p className="mb-4">There is no picture on the timeline. Add a video, an image or a visualizer, or export the sound under Audio.</p>
        <Link to={workspacePath('visualizer', project.id)} className={buttonClass('secondary')}>
          Open Visualizer Studio
        </Link>
      </div>
    );
  }

  const known = support?.key === key;
  const containers = VIDEO_CONTAINERS.filter((id) => !known || support.formats[id]);
  const container = containers.includes(chosen.container) ? chosen.container : containers[0];
  const range = part ?? { start: 0, end };
  const isCanvas = width === settings.canvas.width && height === settings.canvas.height;

  async function start() {
    if (!container) return;
    const video: VideoExportSettings = { container, resolution: isCanvas ? null : { width, height }, quality: chosen.quality };
    try {
      useExportStore.getState().add({ kind: 'video', project, range, settings: video });
      await useProjectStore.getState().updateExportSettings(project.id, { ...project.exportSettings, ...video });
    } catch (error) {
      notify({ tone: 'error', title: 'The export didn’t start', detail: errorMessage(error) });
    }
  }

  return (
    <form
      aria-label="Video export"
      className="grid content-start gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        void start();
      }}
    >
      {container ? (
        <fieldset>
          <legend className="mb-1.5 text-[13px] text-muted">Format</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {containers.map((id) => (
              <label
                key={id}
                className="flex cursor-pointer gap-2.5 rounded-md border border-line bg-raised/50 p-3 has-checked:border-video has-focus-visible:outline-2 has-focus-visible:outline-video"
              >
                <input type="radio" name="container" className="mt-0.5 size-4 accent-video" checked={container === id} onChange={() => setChosen({ ...chosen, container: id })} />
                <span>
                  <span className="font-medium">{FORMATS[id].label}</span>
                  <span className="block text-[13px] text-muted">{FORMATS[id].hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : (
        <p role="alert" className="rounded-md border border-line bg-raised/50 p-3">
          This browser can’t make videos of this size. Choose a smaller one, or use a current version of Chrome or Edge on a computer.
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label="Size"
          value={`${width}x${height}`}
          options={sizes.map((option) => [`${option.width}x${option.height}`, sizeName(option)] as const)}
          onChange={(value) => setChosen({ ...chosen, resolution: sizes.find((option) => `${option.width}x${option.height}` === value) ?? null })}
        />
        <SelectField label="Quality" value={chosen.quality} options={QUALITIES} onChange={(quality) => quality && setChosen({ ...chosen, quality })} />
        <RangeFields end={end} part={part} onChange={setPart} />
      </div>
      {width * height > settings.canvas.width * settings.canvas.height && (
        <p className="text-[13px] text-muted">Text and visualizers become sharper in a larger size. Videos and images only do if their files are large enough.</p>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-line pt-5">
        <button type="submit" disabled={!known || !container} className={buttonClass('primary')}>
          <Upload size={16} aria-hidden="true" /> {busy ? 'Add to queue' : `Export ${container ? FORMATS[container].label : 'video'}`}
        </button>
        <p className="text-[13px] text-muted tabular-nums">
          {formatTimecode(micros(Math.round(range.end - range.start)), 1)}, up to about {formatBytes(estimateVideoSize(size, settings.frameRate, chosen.quality, (range.end - range.start) / 1e6))}, {Number((num / den).toFixed(2))} frames a second
        </p>
      </div>
    </form>
  );
}
