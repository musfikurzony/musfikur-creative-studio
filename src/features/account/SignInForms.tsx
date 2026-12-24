import { useState, type SubmitEvent } from 'react';
import { buttonClass } from '@/components/ui/buttonStyles';
import { cx } from '@/components/ui/cx';
import { Field } from '@/components/ui/Field';
import { isValidName, MIN_PASSWORD_LENGTH } from '@/services/cloud/secrets';
import { useCloudStore } from '@/stores/cloudStore';
import { errorMessage } from '@/stores/errorMessage';
import { PasswordField } from './PasswordField';

const FORMS = {
  signin: { tab: 'Sign in', submit: 'Sign in', busy: 'Signing in…' },
  signup: { tab: 'Create account', submit: 'Create account', busy: 'Creating…' },
  recover: { tab: 'Forgot password', submit: 'Set new password', busy: 'Setting…' },
};
type Form = keyof typeof FORMS;
type Errors = Partial<Record<'name' | 'password' | 'code' | 'form', string>>;

export function SignInForms({ onRecoveryCode }: { onRecoveryCode(code: string): void }) {
  const message = useCloudStore((state) => state.message);
  const [form, setForm] = useState<Form>('signin');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const found: Errors = {};
    if (!isValidName(name)) found.name = 'Use 3 to 30 letters from a to z, digits, dots, dashes or underscores.';
    if (form !== 'signin' && password.length < MIN_PASSWORD_LENGTH) found.password = `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
    if (form === 'signin' && !password) found.password = 'Enter your password.';
    if (form !== 'signin' && !code.trim()) found.code = form === 'signup' ? 'Enter the sign-up code.' : 'Enter your recovery code.';
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    try {
      const { signIn, signUp, recover } = useCloudStore.getState();
      if (form === 'signin') await signIn(name, password);
      else onRecoveryCode(form === 'signup' ? await signUp(name, password, code) : await recover(name, code, password));
    } catch (error) {
      setErrors({ form: errorMessage(error) });
      setBusy(false);
    }
  }

  return (
    <div className="max-w-md">
      {message && (
        <p role="status" className="mb-4 rounded-md border border-line-strong/60 px-3 py-2">
          {message}
        </p>
      )}
      <div role="group" aria-label="What to do" className="mb-5 flex gap-0.5 rounded-md border border-line bg-surface p-0.5">
        {(Object.keys(FORMS) as Form[]).map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={form === id}
            className={cx('min-h-8 flex-1 rounded-sm px-2 py-1 pointer-coarse:min-h-11', form === id ? 'bg-raised text-ink' : 'text-muted hover:text-ink')}
            onClick={() => {
              setForm(id);
              setErrors({});
              setCode('');
            }}
          >
            {FORMS[id].tab}
          </button>
        ))}
      </div>
      <form noValidate className="grid gap-4" onSubmit={(event) => void submit(event)}>
        <Field label="Name" error={errors.name}>
          {(props) => <input {...props} className="field" autoComplete="username" autoCapitalize="none" spellCheck={false} value={name} onChange={(event) => setName(event.target.value)} />}
        </Field>
        {form === 'recover' && (
          <Field label="Recovery code" error={errors.code}>
            {(props) => <input {...props} className="field font-mono" autoComplete="off" autoCapitalize="characters" spellCheck={false} value={code} onChange={(event) => setCode(event.target.value)} />}
          </Field>
        )}
        <PasswordField label={form === 'recover' ? 'New password' : 'Password'} isNew={form !== 'signin'} value={password} error={errors.password} onChange={setPassword} />
        {form === 'signup' && (
          <Field label="Sign-up code, from the owner of this app" error={errors.code}>
            {(props) => <input {...props} className="field" autoComplete="off" autoCapitalize="none" spellCheck={false} value={code} onChange={(event) => setCode(event.target.value)} />}
          </Field>
        )}
        {errors.form && (
          <p role="alert" className="text-danger">
            {errors.form}
          </p>
        )}
        <p className="text-[13px] text-muted">
          {form === 'recover' ? 'This signs you out on all other devices.' : 'All projects on this device will be added to your account.'}
        </p>
        <button type="submit" className={buttonClass('primary', 'md', 'justify-self-start')} disabled={busy}>
          {busy ? FORMS[form].busy : FORMS[form].submit}
        </button>
      </form>
    </div>
  );
}
