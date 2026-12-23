import { buttonClass } from '@/components/ui/buttonStyles';
import { ValueSlider } from '@/components/ui/ValueSlider';
import type { Project } from '@/core/project/schema';
import { clearGainKeys, setGain } from '@/core/timeline/edit';
import { valueAt } from '@/core/timeline/keys';
import type { Clip } from '@/core/timeline/timeline';
import { formatParam } from '@/features/effects/formatParam';
import { KeyframeButton } from '@/features/preview/KeyframeButton';
import { usePlayhead } from '@/features/preview/usePlayhead';
import { usePlaybackStore } from '@/stores/playbackStore';
import { applyEdit } from './editCommands';

/** The volume of a clip, at the playhead when it changes over time. */
export function ClipVolume({ project, clip }: { project: Project; clip: Clip }) {
  const playhead = usePlayhead(true);
  const changing = clip.keys.some((key) => key.property === 'gain');
  const at = Math.max(0, Math.min(clip.duration - 1, playhead - clip.start));
  return (
    <>
      <ValueSlider
        label="Volume"
        value={valueAt(clip.keys, 'gain', at) ?? clip.gain}
        min={-36}
        max={36}
        step={0.5}
        initial={0}
        extra={<KeyframeButton {...{ project, clip, playhead }} property="gain" name="Volume" />}
        format={(value) => formatParam({ unit: 'dB', step: 0.5 }, value)}
        onCommit={(gain) => applyEdit(project.id, 'Clip volume', (p) => setGain(p, clip.id, gain, usePlaybackStore.getState().getPosition()))}
      />
      {changing && (
        <button type="button" className={buttonClass('ghost', 'md', 'mb-1 h-8 w-full')} onClick={() => void applyEdit(project.id, 'Remove volume points', (p) => clearGainKeys(p, clip.id))}>
          Remove all volume points
        </button>
      )}
    </>
  );
}
