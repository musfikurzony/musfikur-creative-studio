import { useState } from 'react';
import { buttonClass } from '@/components/ui/buttonStyles';
import { SelectField } from '@/components/ui/SelectField';
import { splitAtScenes, type Sensitivity } from '@/core/ai/scenes';
import { requireClip } from '@/core/timeline/edit';
import { requestFrames } from '@/services/ai/requests';
import { useAiStore } from '@/stores/aiStore';
import type { HelperProps } from './helpers';
import { useChoice } from './useChoice';
import { change, count, fileOf, pictureClips, usedPart } from './work';

export function ScenesHelper({ project, id }: HelperProps) {
  const clips = pictureClips(project, (clip) => !clip.still);
  const [clipId, setClipId] = useChoice(clips.map(([clip]) => clip));
  const [sensitivity, setSensitivity] = useState<Sensitivity>('normal');

  const start = () =>
    useAiStore.getState().run(id, project.id, async (report, signal) => {
      const clip = requireClip(project, clipId ?? '');
      const { num, den } = project.settings.frameRate;
      const { scenes } = await requestFrames({ file: await fileOf(clip), ...usedPart(clip), task: { kind: 'scenes', framesPerSecond: num / den, sensitivity } }, report, signal);
      const { pieces } = await change(project.id, 'Split into scenes', (p) => splitAtScenes(p, clip.id, scenes.map((scene) => scene * 1e6)));
      return `Split into ${count(pieces, 'scene')}.`;
    });

  if (clips.length === 0) return <p className="text-muted">Add a video to the timeline first.</p>;
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label="Video" value={clipId ?? ''} options={clips} onChange={setClipId} />
        <SelectField label="Find" value={sensitivity} options={[['few', 'Only clear cuts'], ['normal', 'Most cuts'], ['many', 'Small changes too']]} onChange={(value) => value && setSensitivity(value)} />
      </div>
      <button type="button" className={buttonClass('primary', 'md', 'justify-self-start')} onClick={() => void start()}>
        Split into scenes
      </button>
    </>
  );
}
