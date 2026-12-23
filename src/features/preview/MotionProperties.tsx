import { NumberField } from '@/components/ui/Field';
import { Section } from '@/components/ui/Section';
import { SelectField } from '@/components/ui/SelectField';
import type { Project } from '@/core/project/schema';
import { setEntrance, setTransition, trackLane } from '@/core/timeline/edit';
import { ENTRANCE_IDS, entranceLabel, TRANSITION_IDS, TRANSITIONS } from '@/core/timeline/motion';
import { clipEnd, type Clip } from '@/core/timeline/timeline';
import { secondsToMicros } from '@/core/time/micros';
import { applyEdit } from '@/features/timeline/editCommands';

/** How a picture or text replaces the one before it, appears and disappears. */
export function MotionProperties({ project, clip }: { project: Project; clip: Clip }) {
  const lane = trackLane(project, clip.trackId);
  const index = lane.findIndex(({ id }) => id === clip.id);
  const [before, after] = [lane[index - 1], lane[index + 1]];
  const touches = before !== undefined && clipEnd(before) >= clip.start;
  const overlaps = before !== undefined && clipEnd(before) > clip.start;
  const overlapped = after !== undefined && after.start < clipEnd(clip);

  const entrance = (side: 'enter' | 'leave', label: string) => {
    const { type, duration } = clip[side];
    return (
      <div className="grid grid-cols-[1fr_84px] items-end gap-2">
        <SelectField
          label={label}
          value={type}
          options={ENTRANCE_IDS.filter((id) => clip.text || id !== 'typewriter').map((id) => [id, entranceLabel(id)] as const)}
          onChange={(value) => value && void applyEdit(project.id, label, (p) => setEntrance(p, clip.id, side, { type: value }))}
        />
        {type !== 'none' && (
          <NumberField
            decimal
            label="Seconds"
            value={Math.round(duration / 1000) / 1000}
            validate={(seconds) => (seconds >= 0 && seconds <= 60 ? undefined : '0 to 60')}
            onCommit={(seconds) => void applyEdit(project.id, label, (p) => setEntrance(p, clip.id, side, { duration: secondsToMicros(seconds) }))}
          />
        )}
      </div>
    );
  };

  return (
    <Section title="Transitions" active={overlaps || clip.enter.type !== 'none' || clip.leave.type !== 'none'}>
      {touches && (
        <SelectField
          label="From the clip before"
          value={overlaps ? clip.transition : ''}
          options={[...(overlaps ? [] : [['', 'None'] as const]), ...TRANSITION_IDS.map((id) => [id, TRANSITIONS[id].label] as const)]}
          onChange={(value) => value && void applyEdit(project.id, 'Transition', (p) => setTransition(p, clip.id, value))}
        />
      )}
      {overlaps && <p className="text-[13px] text-muted">It lasts as long as the clips overlap. Drag one of them to change that.</p>}
      {!overlaps && entrance('enter', 'Appear')}
      {!overlapped && entrance('leave', 'Disappear')}
    </Section>
  );
}
