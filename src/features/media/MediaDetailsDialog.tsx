import { useState, type RefObject, type SubmitEvent } from 'react';
import { buttonClass } from '@/components/ui/buttonStyles';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { MAX_MEDIA_NAME_LENGTH, type MediaItem } from '@/core/media/schema';
import { mediaRepository } from '@/services/storage';
import { errorMessage } from '@/stores/errorMessage';
import { useMediaStore } from '@/stores/mediaStore';
import { mediaFacts } from './formatMedia';
import { useStoredBlobUrl } from './useStoredBlobUrl';

export interface MediaDialogProps {
  item: MediaItem;
  onClose(): void;
  returnFocus: RefObject<HTMLElement | null>;
}

export function MediaDetailsDialog({ item, onClose, returnFocus }: MediaDialogProps) {
  const [name, setName] = useState(item.name);
  const [error, setError] = useState<string>();
  const changed = name.trim() !== item.name;

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      setError('Give the file a name.');
      return;
    }
    try {
      await useMediaStore.getState().rename(item.id, name);
      onClose();
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }

  return (
    <Modal open wide returnFocus={returnFocus} onOpenChange={(open) => !open && onClose()} title={item.name}>
      <MediaPreview item={item} />
      <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
        {mediaFacts(item).map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted">{label}</dt>
            <dd className="tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <form className="mt-5" onSubmit={(event) => void submit(event)}>
        <Field label="Name in the library" error={error}>
          {(props) => (
            <input
              {...props}
              className="field"
              maxLength={MAX_MEDIA_NAME_LENGTH}
              autoComplete="off"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setError(undefined);
              }}
            />
          )}
        </Field>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className={buttonClass('ghost')} onClick={onClose}>
            {changed ? 'Cancel' : 'Close'}
          </button>
          <button type="submit" className={buttonClass('primary')} disabled={!changed}>
            Save name
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Uses the browser's own player. The app's playback engine arrives in Phase 3. */
function MediaPreview({ item }: { item: MediaItem }) {
  const { url, failed } = useStoredBlobUrl(item.id, mediaRepository.getFile);
  const [playbackFailed, setPlaybackFailed] = useState(false);

  if (failed || playbackFailed) {
    return (
      <p role="alert" className="rounded-md bg-bg p-4 text-muted">
        {failed ? 'The file can’t be read from this browser’s storage.' : 'This browser can’t play this file. It’s still stored safely.'}
      </p>
    );
  }
  if (!url) return <div className="h-40 rounded-md bg-bg" />;
  const onError = () => setPlaybackFailed(true);
  if (item.kind === 'audio') return <audio controls src={url} onError={onError} aria-label={item.name} className="w-full" />;
  const className = 'mx-auto max-h-[45vh] max-w-full rounded-sm bg-black';
  return item.kind === 'video' ? (
    <video controls playsInline src={url} onError={onError} aria-label={item.name} className={className} />
  ) : (
    <img src={url} alt={item.name} onError={onError} className={className} />
  );
}
