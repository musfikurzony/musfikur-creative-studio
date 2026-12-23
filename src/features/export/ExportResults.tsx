import { Check, Download, FolderPlus, TriangleAlert, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { buttonClass } from '@/components/ui/buttonStyles';
import { cx } from '@/components/ui/cx';
import { gainToDb } from '@/core/dsp/types';
import { formatBytes } from '@/features/media/formatMedia';
import { errorMessage } from '@/stores/errorMessage';
import { useExportStore, type ExportItem } from '@/stores/exportStore';
import { notify } from '@/stores/notificationStore';

export function ExportResults({ items, busy }: { items: ExportItem[]; busy: boolean }) {
  const { cancel, clear } = useExportStore();
  return (
    <section aria-label="Exported files">
      <div className="mb-3 flex h-8 items-center justify-between">
        <h2 className="text-base font-semibold">Files</h2>
        {busy ? (
          <button type="button" className={buttonClass('secondary', 'md', 'h-8 px-2.5')} onClick={() => cancel()}>
            <X size={15} aria-hidden="true" /> Cancel export
          </button>
        ) : (
          items.length > 0 && (
            <button type="button" className={buttonClass('ghost', 'md', 'h-8 px-2.5')} onClick={clear}>
              Clear
            </button>
          )
        )}
      </div>
      {items.length === 0 && <p className="text-muted">Your exported files show here. You can keep working in another workspace during an export.</p>}
      <ul className="grid grid-cols-1 gap-2">
        {items.map((item) => (
          <Result key={item.id} item={item} isQueue={items.length > 1} />
        ))}
      </ul>
    </section>
  );
}

const timeLeft = (seconds: number) => (seconds < 60 ? 'less than a minute left' : `about ${Math.round(seconds / 60)} min left`);

/** Plays the finished file itself, to check it before it is shared. */
function Watch({ file, name }: { file: Blob; name: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    if (ref.current) ref.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return <video ref={ref} controls playsInline preload="metadata" aria-label={name} className="mt-3 max-h-72 w-full rounded-sm bg-black" />;
}

function Result({ item, isQueue }: { item: ExportItem; isQueue: boolean }) {
  const { save, addToProject, cancel } = useExportStore();
  const [adding, setAdding] = useState(false);
  const { status, file, peak = 0 } = item;
  const tooLoud = status === 'done' && peak > 1 && !item.unlimited;
  async function add() {
    setAdding(true);
    try {
      await addToProject(item.id);
    } catch (error) {
      notify({ tone: 'error', title: 'The file wasn’t added', detail: errorMessage(error) });
    } finally {
      setAdding(false);
    }
  }
  return (
    <li className="rounded-md border border-line bg-raised/50 p-3">
      <p className="font-medium break-words">{item.fileName}</p>
      <p role="status" className={cx('text-[13px] tabular-nums', status === 'failed' ? 'text-danger' : 'text-muted')}>
        {status === 'waiting' && 'Waiting'}
        {status === 'working' && `Exporting ${Math.round(item.progress * 100)}%${item.secondsLeft === undefined ? '' : `, ${timeLeft(item.secondsLeft)}`}`}
        {status === 'cancelled' && 'Cancelled'}
        {status === 'failed' && item.message}
        {status === 'done' && file && `Done, ${[formatBytes(file.size), item.details, peak > 0 && `peak ${gainToDb(peak).toFixed(1)} dB`].filter(Boolean).join(', ')}`}
      </p>
      {status === 'working' && <progress aria-label={`Exporting ${item.fileName}`} className="mt-2 h-1.5 w-full accent-video" value={item.progress} />}
      {(status === 'waiting' || status === 'working') && isQueue && (
        <button type="button" aria-label={`Cancel ${item.fileName}`} className={buttonClass('ghost', 'md', 'mt-2 h-8 px-2.5')} onClick={() => cancel(item.id)}>
          <X size={15} aria-hidden="true" /> Cancel this one
        </button>
      )}
      {item.kind === 'video' && file && <Watch file={file} name={item.fileName} />}
      {tooLoud && (
        <p className="mt-2 flex gap-2 text-[13px]">
          <TriangleAlert size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-danger" />
          The mix was too loud, so its peaks were cut off. {item.kind === 'audio' && 'Turn on Normalize, or add'}{item.kind === 'video' && 'Add'} a limiter to the whole mix.
        </p>
      )}
      {status === 'done' && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          <button type="button" className={buttonClass('secondary', 'md', 'h-8 px-2.5')} onClick={() => save(item.id)}>
            <Download size={15} aria-hidden="true" /> Save file
          </button>
          <button type="button" disabled={adding || item.added} className={buttonClass('ghost', 'md', 'h-8 px-2.5')} onClick={() => void add()}>
            {item.added ? <Check size={15} aria-hidden="true" /> : <FolderPlus size={15} aria-hidden="true" />}
            {item.added ? 'In project media' : adding ? 'Adding…' : 'Add to project media'}
          </button>
        </div>
      )}
    </li>
  );
}
