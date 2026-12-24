import { Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';
import { buttonClass } from '@/components/ui/buttonStyles';
import { Field } from '@/components/ui/Field';

interface Props {
  label: string;
  value: string;
  isNew?: boolean;
  error?: string | undefined;
  onChange(value: string): void;
}

export function PasswordField({ label, value, isNew = false, error, onChange }: Props) {
  const [visible, setVisible] = useState(false);
  return (
    <Field label={label} error={error}>
      {(props) => (
        <span className="relative block">
          <input {...props} type={visible ? 'text' : 'password'} className="field pr-11" autoComplete={isNew ? 'new-password' : 'current-password'} value={value} onChange={(event) => onChange(event.target.value)} />
          <button type="button" aria-label={visible ? 'Hide password' : 'Show password'} className={buttonClass('ghost', 'icon', 'absolute top-1/2 right-0.5 -translate-y-1/2')} onClick={() => setVisible(!visible)}>
            {visible ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
          </button>
        </span>
      )}
    </Field>
  );
}
