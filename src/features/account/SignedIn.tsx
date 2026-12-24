import { useRef, useState, type RefObject, type SubmitEvent } from 'react';
import { buttonClass } from '@/components/ui/buttonStyles';
import { Modal } from '@/components/ui/Modal';
import { timeAgo } from '@/features/projects/format';
import type { CloudUser } from '@/services/cloud/client';
import { useCloudStore } from '@/stores/cloudStore';
import { errorMessage } from '@/stores/errorMessage';
import { notify } from '@/stores/notificationStore';
import { PasswordField } from './PasswordField';

export function SignedIn({ user }: { user: CloudUser }) {
  const { status, message, lastSynced, problems, foreign, sync, signOut, adoptForeign } = useCloudStore();
  const [deleting, setDeleting] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);

  const headline = { idle: 'Not synced yet', syncing: 'Syncing…', synced: 'Up to date', offline: 'Offline', error: 'Needs attention' }[status];

  async function leave() {
    try {
      await signOut();
      notify({ tone: 'info', title: 'Signed out', detail: 'Your projects are still on this device.' });
    } catch (error) {
      notify({ tone: 'error', title: 'You weren’t signed out', detail: errorMessage(error) });
    }
  }

  return (
    <div className="grid max-w-md gap-6">
      <section aria-label="Sync status" className="rounded-lg border border-line bg-surface p-4">
        <p>
          Signed in as <strong className="font-semibold">{user.name}</strong>
        </p>
        <p role="status" className="mt-1 text-muted">
          {headline}
          {lastSynced !== undefined && status !== 'syncing' && `. Last synced ${timeAgo(lastSynced)}`}
        </p>
        {problems.length > 0 ? (
          <ul className="mt-2 text-danger">
            {problems.map((problem, index) => (
              <li key={index}>
                {problem.name}: {problem.message}
              </li>
            ))}
          </ul>
        ) : (
          message && status !== 'syncing' && <p className="mt-2 text-danger">{message}</p>
        )}
        <button type="button" className={buttonClass('primary', 'md', 'mt-4')} disabled={status === 'syncing'} onClick={() => void sync()}>
          Sync now
        </button>
        <p className="mt-3 text-[13px] text-muted">Changes are sent a few seconds after you make them.</p>
      </section>

      {foreign > 0 && (
        <section aria-label="Projects of another account" className="rounded-lg border border-line bg-surface p-4">
          <p>{foreign === 1 ? 'One project on this device belongs' : `${foreign} projects on this device belong`} to another account and {foreign === 1 ? 'isn’t' : 'aren’t'} synced here.</p>
          <button type="button" className={buttonClass('secondary', 'md', 'mt-3')} onClick={() => void adoptForeign()}>
            Add to my account
          </button>
        </section>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="button" className={buttonClass()} onClick={() => void leave()}>
          Sign out
        </button>
        <button ref={trigger} type="button" className={buttonClass('ghost')} onClick={() => setDeleting(true)}>
          Delete account
        </button>
      </div>
      {deleting && <DeleteAccountDialog onClose={() => setDeleting(false)} returnFocus={trigger} />}
    </div>
  );
}

function DeleteAccountDialog({ onClose, returnFocus }: { onClose(): void; returnFocus: RefObject<HTMLElement | null> }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    try {
      await useCloudStore.getState().deleteAccount(password);
      onClose();
      notify({ tone: 'info', title: 'Account deleted', detail: 'Your projects are still on this device.' });
    } catch (cause) {
      setError(errorMessage(cause));
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      alert
      returnFocus={returnFocus}
      onOpenChange={(open) => !open && onClose()}
      title="Delete your account?"
      description="This deletes your account and all projects in the cloud. You can’t undo it. Projects stay on the devices they are on now."
    >
      <form className="grid gap-5" onSubmit={(event) => void submit(event)}>
        <PasswordField label="Password" value={password} error={error} onChange={setPassword} />
        <div className="flex justify-end gap-2">
          <button type="button" className={buttonClass('ghost')} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={buttonClass('danger')} disabled={busy || !password}>
            {busy ? 'Deleting…' : 'Delete account'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
