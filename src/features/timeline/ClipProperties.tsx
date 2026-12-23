import { useState } from 'react';
import { buttonClass } from '@/components/ui/buttonStyles';
import { Field, NumberField } from '@/components/ui/Field';
import type { Project } from '@/core/project/schema';
import { detachSound, fillToEnd, moveClip, reverse, setClipMuted, setClipSound, setFade, setSpeed, shiftGain, trimClip, type EditResult } from '@/core/timeline/edit';
import { tracksOf } from '@/core/timeline/tracks';
import { hasSound, type Clip } from '@/core/timeline/timeline';
import { secondsToMicros, type Micros } from '@/core/time/micros';
import { ValueSlider } from '@/components/ui/ValueSlider';
import { PictureProperties } from '@/features/preview/PictureProperties';
import { LookProperties } from '@/features/preview/LookProperties';
import { MotionProperties } from '@/features/preview/MotionProperties';
import { VisualProperties } from '@/features/visualizer/VisualProperties';
import { templateOf } from '@/core/visualizer/registry';
import { TextProperties } from '@/features/text/TextProperties';
import { analyzePart, partOf } from '@/features/analysis/mixJob';
import { errorMessage } from '@/stores/errorMessage';
import { notify } from '@/stores/notificationStore';
import { ClipVolume } from './ClipVolume';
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
  const [busy, setBusy] = useState(false);
  async function normalize() {
    setBusy(true);
    try {
      const { analysis } = await analyzePart(partOf(project, { clipId: clip.id }), project.settings.sampleRate, () => undefined, new AbortController().signal);
      if (analysis.peak < -90) throw new Error('This clip is silent.');
      await applyEdit(project.id, 'Normalize', (p) => shiftGain(p, clip.id, -1 - analysis.peak));
    } catch (error) {
      notify({ tone: 'error', title: 'Normalize didn’t work', detail: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  }
  const kind = project.tracks.find((track) => track.id === clip.trackId)?.kind ?? 'audio';
  const tracks = tracksOf(project, kind);
  const audible = hasSound(clip);
  const length = toSeconds(clip.duration);
  return (
    <div className="grid gap-4">
      <p className="truncate" title={asset?.name}>
        {clip.text ? 'Text' : clip.visual ? (templateOf(clip.visual.template)?.name ?? 'Visualizer') : (asset?.name ?? 'Missing file')} <span className="text-muted tabular-nums">({length} s)</span>
      </p>
      {kind !== 'audio' && (
        <div className="border-b border-line">
          {clip.text && <TextProperties project={project} clip={clip} text={clip.text} />}
          {clip.visual && <VisualProperties project={project} clip={clip} visual={clip.visual} />}
          <PictureProperties project={project} clip={clip} />
          {!clip.text && <LookProperties project={project} clip={clip} />}
          <MotionProperties project={project} clip={clip} />
        </div>
      )}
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
      {clip.still && field('Length (seconds)', clip.duration, 'Length', (p, time) => trimClip(p, clip.id, 'end', clip.start + time))}
      {audible && <div className="grid grid-cols-2 gap-3">
        {field('Fade in (seconds)', clip.fadeIn, 'Fade in', (p, time) => setFade(p, clip.id, 'fadeIn', time), length)}
        {field('Fade out (seconds)', clip.fadeOut, 'Fade out', (p, time) => setFade(p, clip.id, 'fadeOut', time), length)}
      </div>}
      {audible && <div>
        <ClipVolume project={project} clip={clip} />
        <button type="button" disabled={busy} className={buttonClass('secondary', 'md', 'h-8 w-full')} onClick={() => void normalize()}>
          {busy ? 'Measuring…' : 'Normalize to −1 dB'}
        </button>
      </div>}
      {kind === 'audio' && project.tracks.some((track) => track.kind !== 'audio') && (
        <button type="button" className={buttonClass('secondary', 'md', 'h-8 w-full')} onClick={() => void applyEdit(project.id, 'Fill to the end', (p) => fillToEnd(p, clip.id))}>
          Fill to the end of the video
        </button>
      )}
      {kind === 'video' && !clip.still && (
        <div className="grid gap-3">
          <Check
            label="Play the sound of this video"
            checked={!clip.muted}
            onChange={() => void applyEdit(project.id, clip.muted ? 'Sound on' : 'Sound off', (p) => setClipMuted(p, clip.id, !clip.muted))}
          />
          {audible && (
            <button type="button" className={buttonClass('secondary', 'md', 'h-8 w-full')} onClick={() => void applyEdit(project.id, 'Detach sound', (p) => detachSound(p, clip.id))}>
              Detach sound
            </button>
          )}
        </div>
      )}
      {!clip.still && <><NumberField
        decimal
        label="Speed (%)"
        value={Math.round(clip.speed * 1000) / 10}
        validate={(percent) => (percent >= 25 && percent <= 400 ? undefined : 'Enter 25 to 400.')}
        onCommit={(percent) => void applyEdit(project.id, 'Speed', (p) => setSpeed(p, clip.id, percent / 100))}
      />
      {audible && <><Check
        label="Keep the pitch when changing speed"
        checked={clip.keepPitch}
        onChange={() => void applyEdit(project.id, 'Keep pitch', (p) => setClipSound(p, clip.id, { keepPitch: !clip.keepPitch }))}
      />
      <ValueSlider
        label="Pitch"
        value={clip.pitch}
        min={-12}
        max={12}
        step={0.5}
        initial={0}
        format={(value) => `${value > 0 ? '+' : ''}${value} semitones`}
        onCommit={(pitch) => applyEdit(project.id, 'Pitch', (p) => setClipSound(p, clip.id, { pitch }))}
      /></>}
      <Check
        label="Play backwards"
        checked={clip.reversed}
        onChange={() => void applyEdit(project.id, 'Reverse', (p) => reverse(p, { clipId: clip.id }))}
      /></>}
    </div>
  );
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange(): void }) {
  return (
    <label className="flex cursor-pointer items-center gap-2.5">
      <input type="checkbox" className="size-4 accent-video" checked={checked} onChange={onChange} />
      {label}
    </label>
  );
}
