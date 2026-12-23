import { buttonClass } from '@/components/ui/buttonStyles';
import { SelectField } from '@/components/ui/SelectField';
import { autoLook } from '@/core/ai/autoLook';
import { filterChange } from '@/core/color/look';
import { requireClip, setLook } from '@/core/timeline/edit';
import { requestFrames } from '@/services/ai/requests';
import { useAiStore } from '@/stores/aiStore';
import type { HelperProps } from './helpers';
import { useChoice } from './useChoice';
import { change, fileOf, pictureClips, usedPart } from './work';

export function ColorsHelper({ project, id }: HelperProps) {
  const clips = pictureClips(project, () => true);
  const [clipId, setClipId] = useChoice(clips.map(([clip]) => clip));

  const start = () =>
    useAiStore.getState().run(id, project.id, async (report, signal) => {
      const clip = requireClip(project, clipId ?? '');
      const { pixels } = await requestFrames({ file: await fileOf(clip), ...usedPart(clip), task: { kind: 'colors' } }, report, signal);
      const look = autoLook(pixels);
      if (Object.keys(look).length === 0) return 'This picture has too little in it to judge its light, so nothing was changed.';
      await change(project.id, 'Improve light and color', (p) => setLook(p, clip.id, () => filterChange(look)));
      return 'Done. You can change it with the color sliders of the clip in the Video Studio.';
    });

  if (clips.length === 0) return <p className="text-muted">Add a video or an image to the timeline first.</p>;
  return (
    <>
      <SelectField label="Clip" value={clipId ?? ''} options={clips} onChange={setClipId} />
      <p className="text-[13px] text-muted">Sets light, contrast and white balance, in place of the colors the clip has now.</p>
      <button type="button" className={buttonClass('primary', 'md', 'justify-self-start')} onClick={() => void start()}>
        Improve
      </button>
    </>
  );
}
