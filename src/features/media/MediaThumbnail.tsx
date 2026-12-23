import { AudioLines, FileQuestionMark, Film, Image } from 'lucide-react';
import type { MediaKind } from '@/core/media/schema';
import { mediaRepository } from '@/services/storage';
import { useStoredBlobUrl } from './useStoredBlobUrl';

const LOOK = {
  audio: { Icon: AudioLines, className: 'text-audio' },
  video: { Icon: Film, className: 'text-video' },
  image: { Icon: Image, className: 'text-ink' },
};

export function MediaThumbnail({ id, kind }: { id: string; kind: MediaKind }) {
  const { url } = useStoredBlobUrl(id, mediaRepository.getThumbnail);
  if (url) return <img src={url} alt="" className="size-full object-contain" />;
  const { Icon, className } = LOOK[kind];
  return <Icon size={32} strokeWidth={1.5} aria-hidden="true" className={className} />;
}

export const MissingThumbnail = () => <FileQuestionMark size={32} strokeWidth={1.5} aria-hidden="true" className="text-danger" />;
