import { buttonClass } from '@/components/ui/buttonStyles';
import { SelectField } from '@/components/ui/SelectField';
import { reframe } from '@/core/ai/follow';
import { requireClip } from '@/core/timeline/edit';
import { requestPeople } from '@/services/ai/requests';
import { useAiStore } from '@/stores/aiStore';
import type { HelperProps } from './helpers';
import { useChoice } from './useChoice';
import { change, fileOf, pictureClips, usedPart } from './work';

export function ReframeHelper({ project, id }: HelperProps) {
  const clips = pictureClips(project, (clip) => !clip.still);
  const [clipId, setClipId] = useChoice(clips.map(([clip]) => clip));
  const { width, height } = project.settings.canvas;

  const start = () =>
    useAiStore.getState().run(id, project.id, async (report, signal) => {
      const clip = requireClip(project, clipId ?? '');
      const { sightings, person, size } = await requestPeople({ file: await fileOf(clip), ...usedPart(clip), task: { kind: 'follow' } }, report, signal);
      await change(project.id, 'Automatic reframing', (p) => reframe(p, clip.id, size, sightings));
      return person ? 'Done. The picture now follows the person. Its keyframes can be changed in the Video Studio.' : 'No person was found, so the picture follows what moves. Its keyframes can be changed in the Video Studio.';
    });

  if (clips.length === 0) return <p className="text-muted">Add a video to the timeline first.</p>;
  return (
    <>
      <SelectField label="Video" value={clipId ?? ''} options={clips} onChange={setClipId} />
      <p className="text-[13px] text-muted">
        Fills the shape of this project, {width} × {height}, and moves the picture so that people stay in view. To make a vertical version of a film, first duplicate the project and change its size.
      </p>
      <button type="button" className={buttonClass('primary', 'md', 'justify-self-start')} onClick={() => void start()}>
        Reframe
      </button>
    </>
  );
}
