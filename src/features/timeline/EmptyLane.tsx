import { AudioLines, Film, Type } from 'lucide-react';
import { cx } from '@/components/ui/cx';
import type { TrackKind } from '@/core/timeline/tracks';

const LANES = {
  text: { icon: Type, name: 'Text', hint: 'Titles and subtitles go here', color: 'text-ink' },
  video: { icon: Film, name: 'Video', hint: 'Drop videos and images here', color: 'text-video' },
  audio: { icon: AudioLines, name: 'Audio', hint: 'Drop music, voices and sounds here', color: 'text-audio' },
};

/** Shows where files of a kind go while the project has no track for them. The track is made with the first clip. */
export function EmptyLane({ kind, isDropTarget }: { kind: TrackKind; isDropTarget: boolean }) {
  const { icon: Icon, name, hint, color } = LANES[kind];
  return (
    <div data-testid={`empty-lane-${kind}`} className={cx('border-b border-line px-2 py-1', isDropTarget && 'outline-2 -outline-offset-2 outline-video')}>
      <div className="flex h-7 items-center rounded-md border border-dashed border-line-strong/60">
        <p className="sticky left-2 flex items-center gap-2 px-2.5 text-[13px]">
          <Icon size={15} aria-hidden="true" className={color} />
          <span className="font-medium">{name}</span>
          <span className="text-muted">{hint}</span>
        </p>
      </div>
    </div>
  );
}
