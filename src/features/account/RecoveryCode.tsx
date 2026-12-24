import { Copy, Download } from 'lucide-react';
import { useState } from 'react';
import { buttonClass } from '@/components/ui/buttonStyles';
import { saveFile } from '@/services/saveFile';
import { useCloudStore } from '@/stores/cloudStore';
import { notify } from '@/stores/notificationStore';

/** The only way back in without the password, because there is no email address to write to. */
export function RecoveryCode({ code, onDone }: { code: string; onDone(): void }) {
  const [saved, setSaved] = useState(false);
  const name = useCloudStore((state) => state.user?.name);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      notify({ tone: 'info', title: 'Recovery code copied' });
    } catch {
      notify({ tone: 'error', title: 'The code wasn’t copied', detail: 'Select it and copy it yourself, or save it as a file.' });
    }
  }

  return (
    <section aria-labelledby="recovery-heading" className="max-w-md rounded-lg border border-line-strong/60 bg-surface p-5">
      <h2 id="recovery-heading" className="text-base font-semibold">
        Save your recovery code
      </h2>
      <p className="mt-1.5 text-muted">If you forget your password, this code is the only way back into your account. It’s shown only now.</p>
      <p data-testid="recovery-code" className="my-4 rounded-md bg-bg px-3 py-3 text-center font-mono text-[15px] break-words select-all">
        {code}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={buttonClass()} onClick={() => void copy()}>
          <Copy size={15} aria-hidden="true" /> Copy
        </button>
        <button
          type="button"
          className={buttonClass()}
          onClick={() => saveFile(new Blob([`Musfikur Creative Studio\nName: ${name ?? ''}\nRecovery code: ${code}\n`], { type: 'text/plain' }), 'recovery-code.txt')}
        >
          <Download size={15} aria-hidden="true" /> Save as a file
        </button>
      </div>
      <label className="mt-5 flex items-center gap-2.5">
        <input type="checkbox" className="size-4 accent-video" checked={saved} onChange={(event) => setSaved(event.target.checked)} />I’ve kept the code in a safe place
      </label>
      <button type="button" className={buttonClass('primary', 'md', 'mt-4')} disabled={!saved} onClick={onDone}>
        Continue
      </button>
    </section>
  );
}
