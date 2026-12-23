import { Field, NumberField } from '@/components/ui/Field';
import type { Project } from '@/core/project/schema';
import { moveClip, reverse, setFade, type EditResult } from '@/core/timeline/edit';
import { audioTracks } from '@/core/timeline/tracks';
import type { Clip } from '@/core/timeline/timeline';
import { secondsToMicros, type Micros } from '@/core/time/micros';
import { applyEdit } from './editCommands';

const toSeconds = (time: Micros) => Math.round(time / 1000) / 1000;
const isTime = (value: number) => (Number.isFinite(value) && value >= 0 && value < 360_000 ? undefined : 'Enter seconds, 0 or more.');

/** Exact values for the selected clip. */
export function ClipProperties({ project, clip }: { project: Project; clip: Clip }) {
  const asset = project.assets.find((a) => a.id === clip.assetId);
  const field = (label: string, value: Micros, name: string, change: (p: Project, time: number) => EditResult, max = Infinity) => (
    <NumberField
      decimal
      label={label}
      value={toSeconds(value)}
      validate={(seconds) => isTime(seconds) ?? (seconds > max ? `At most ${max} seconds.` : undefined)}
      onCommit={(seconds) => void applyEdit(project.id, name, (p) => change(p, secondsToMicros(seconds)))}
    />
  );
  const tracks = audioTracks(project);
  const length = toSeconds(clip.duration);
  return (
    <div className="grid gap-4">
      <p className="truncate" title={asset?.name}>
        {asset?.name ?? 'Missing file'} <span className="text-muted tabular-nums">({length} s)</span>
      </p>
      {tracks.length > 1 && (
        <Field label="Track">
          {(props) => (
            <select
              {...props}
              className="field"
              value={clip.trackId}
              onChange={({ target }) => void applyEdit(project.id, 'Move', (p) => ({ ...moveClip(p, clip.id, clip.start, target.value), selectClip: clip.id }))}
            >
              {tracks.map((track) => (
                <option key={track.id} value={track.id}>
                  {track.name}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      {field('Starts at (seconds)', clip.start, 'Move', (p, time) => moveClip(p, clip.id, time))}
      <div className="grid grid-cols-2 gap-3">
        {field('Fade in (seconds)', clip.fadeIn, 'Fade in', (p, time) => setFade(p, clip.id, 'fadeIn', time), length)}
        {field('Fade out (seconds)', clip.fadeOut, 'Fade out', (p, time) => setFade(p, clip.id, 'fadeOut', time), length)}
      </div>
      <label className="flex cursor-pointer items-center gap-2.5">
        <input
          type="checkbox"
          className="size-4 accent-video"
          checked={clip.reversed}
          onChange={() => void applyEdit(project.id, 'Reverse', (p) => reverse(p, { clipId: clip.id }))}
        />
        Play backwards
      </label>
    </div>
  );
}
