import { useCloudStore } from '@/stores/cloudStore';
import { useState } from 'react';
import { RecoveryCode } from './RecoveryCode';
import { SignedIn } from './SignedIn';
import { SignInForms } from './SignInForms';

export function AccountPage() {
  const user = useCloudStore((state) => state.user);
  // Shown once, right after it was made.
  const [recoveryCode, setRecoveryCode] = useState<string>();

  return (
    <div className="mx-auto grid max-w-4xl gap-8 px-4 py-8 sm:px-6 md:grid-cols-[minmax(0,1fr)_300px] md:gap-12 md:py-12">
      <title>Cloud sync · Musfikur Creative Studio</title>
      <div className="min-w-0">
        <h1 className="font-wide text-2xl">Cloud sync</h1>
        <p className="mt-2 mb-6 max-w-[60ch] text-muted">Work on the same projects on several devices. The app works fully without an account too.</p>
        {recoveryCode ? <RecoveryCode code={recoveryCode} onDone={() => setRecoveryCode(undefined)} /> : user ? <SignedIn user={user} /> : <SignInForms onRecoveryCode={setRecoveryCode} />}
      </div>
      <aside className="grid content-start gap-5 text-[13px] text-muted">
        <section>
          <h2 className="mb-1 font-medium text-ink">What is synced</h2>
          <p>Your projects with all their edits, texts and settings, and the names of the files they use.</p>
        </section>
        <section>
          <h2 className="mb-1 font-medium text-ink">What is not</h2>
          <p>The videos, sounds and images themselves. Import the same files on the other device, and they find their places. Earlier versions also stay on each device.</p>
        </section>
        <section>
          <h2 className="mb-1 font-medium text-ink">Privacy</h2>
          <p>You need no email address. Your password never leaves this device, only a key made from it. Whoever runs this app could read synced projects.</p>
        </section>
      </aside>
    </div>
  );
}
