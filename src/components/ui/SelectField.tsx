import { Field } from './Field';

interface Props<T extends string> {
  label: string;
  value: T | '';
  options: readonly (readonly [value: T | '', label: string])[];
  /** Gets the value itself: the element goes back to `value` before a save that takes a moment is done. */
  onChange(value: T | ''): void;
}

export const SelectField = <T extends string>({ label, value, options, onChange }: Props<T>) => (
  <Field label={label}>
    {(props) => (
      <select {...props} className="field" value={value} onChange={({ target }) => onChange(target.value as T | '')}>
        {options.map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    )}
  </Field>
);
