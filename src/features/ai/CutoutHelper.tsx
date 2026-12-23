import { useState } from 'react';
import { buttonClass } from '@/components/ui/buttonStyles';
import { SelectField } from '@/components/ui/SelectField';
import { showCutout } from '@/core/ai/cutout';
import { requireClip } from '@/core/timeline/edit';
import { sourceLength } from '@/core/timeline/timeline';
import { requestPeople } from '@/services/ai/requests';
import { useAiStore } from '@/stores/aiStore';
import { useMediaStore } from '@/stores/mediaStore';
import { useProjectStore } from '@/stores/projectStore';
import type { HelperProps } from './helpers';
import { useChoice } from './useChoice';
import { change, fileOf, pictureClips, usedPart } from './work';

export function CutoutHelper({ project, id }: HelperProps) {
  const clips = pictureClips(project, () => true);
  const [clipId, setClipId] = useChoice(clips.map(([clip]) => clip));
  const [quality, setQuality] = useState<'normal' | 'fine'>('normal');
  const chosen = project.clips.find((clip) => clip.id === clipId);
  const seconds = chosen && !chosen.still ? sourceLength(chosen) / 1e6 : 0;

  const start = () =>
    useAiStore.getState().run(id, project.id, async (report, signal) => {
      const clip = requireClip(project, clipId ?? '');
      const { num, den } = project.settings.frameRate;
      const { file } = await requestPeople(
        { file: await fileOf(clip), ...usedPart(clip), task: { kind: 'cutout', still: clip.still, framesPerSecond: num / den, fine: quality === 'fine' } },
        report,
        signal,
      );
      if (!file) throw new Error('Nothing was cut out.');
      report(undefined, 'Adding the result');
      const name = (project.assets.find((asset) => asset.id === clip.assetId)?.name ?? 'Picture').replace(/\.[^.]+$/, '');
      const media = useMediaStore.getState();
      let failure: unknown = new Error('The result couldn’t be saved on this device.');
      await media.importFiles([new File([file], `${name} cut out.${clip.still ? 'png' : 'webm'}`, { type: file.type })], async (item) => {
        try {
          await useProjectStore.getState().addMedia(project.id, [item]);
          await change(project.id, 'Remove the background', (p) => showCutout(p, clip.id, item.id));
          failure = undefined;
        } catch (error) {
          failure = error;
          throw error;
        }
      });
      const problem = useMediaStore.getState().jobs.find((job) => job.status === 'failed')?.message;
      if (failure) throw problem ? new Error(problem) : failure;
      useMediaStore.getState().clearJobs();
      return 'The background is gone. Put another picture on a track below this one to fill it.';
    });

  if (clips.length === 0) return <p className="text-muted">Add a video or an image with a person in it to the timeline first.</p>;
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label="Clip" value={clipId ?? ''} options={clips} onChange={setClipId} />
        {seconds > 0 && <SelectField label="Edges" value={quality} options={[['normal', 'Normal'], ['fine', 'Finer, takes twice as long']]} onChange={(value) => value && setQuality(value)} />}
      </div>
      <p className="text-[13px] text-muted">
        Finds people, not things or animals.
        {seconds > 0 && ' Every frame is looked at by itself, so a video takes many times its length. Cut it to the part you need first.'} The original file stays in Media.
      </p>
      <button type="button" className={buttonClass('primary', 'md', 'justify-self-start')} onClick={() => void start()}>
        Remove the background
      </button>
    </>
  );
}
