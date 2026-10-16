import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { cx } from './cx';

const CONTROL =
  'w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 placeholder:text-slate-400 ' +
  'focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100 disabled:bg-slate-100 aria-[invalid=true]:border-red-500';

export function Field({
  label,
  error,
  hint,
  children,
  className,
  required,
}: {
  label: ReactNode;
  error?: string;
  hint?: ReactNode;
  children: (id: string, describedBy: string | undefined) => ReactNode;
  className?: string;
  required?: boolean;
}) {
  const id = useId();
  const msgId = `${id}-msg`;
  return (
    <div className={cx('space-y-1', className)}>
      <label htmlFor={id} className="block text-sm font-medium text-slate-700">
        {label}
        {required && <span className="text-red-600"> *</span>}
      </label>
      {children(id, error || hint ? msgId : undefined)}
      {error ? (
        <p id={msgId} className="text-sm text-red-600">
          {error}
        </p>
      ) : (
        hint && (
          <p id={msgId} className="text-xs text-slate-500">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

export function TextInput({
  className,
  invalid,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return <input aria-invalid={invalid || undefined} className={cx(CONTROL, 'h-11', className)} {...props} />;
}

export function TextArea({
  className,
  invalid,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }) {
  return (
    <textarea
      aria-invalid={invalid || undefined}
      className={cx(CONTROL, 'min-h-20 py-2', className)}
      {...props}
    />
  );
}

export function Select({
  className,
  invalid,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }) {
  return (
    <select aria-invalid={invalid || undefined} className={cx(CONTROL, 'h-11', className)} {...props}>
      {children}
    </select>
  );
}

export function Checkbox({
  label,
  checked,
  onChange,
  disabled,
  description,
}: {
  label: ReactNode;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  description?: ReactNode;
}) {
  return (
    <label className={cx('flex items-start gap-3 py-1', disabled ? 'opacity-60' : 'cursor-pointer')}>
      <input
        type="checkbox"
        className="mt-0.5 h-5 w-5 rounded border-slate-300 accent-brand-700"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>
        <span className="text-sm text-slate-800">{label}</span>
        {description && <span className="block text-xs text-slate-500">{description}</span>}
      </span>
    </label>
  );
}

export interface ChoiceOption<T extends string> {
  value: T;
  label: ReactNode;
  disabled?: boolean;
  hint?: string;
}

/**
 * Botones grandes de selección única (§5.1): captura rápida con una mano y
 * sin teclado. Accesible como radiogroup.
 */
export function ChoiceGroup<T extends string>({
  options,
  value,
  onChange,
  columns = 3,
  name,
  invalid,
  ariaLabel,
}: {
  options: ChoiceOption<T>[];
  value: T | undefined;
  onChange: (v: T) => void;
  columns?: 2 | 3 | 4;
  name: string;
  invalid?: boolean;
  ariaLabel?: string;
}) {
  const cols = { 2: 'grid-cols-2', 3: 'grid-cols-2 sm:grid-cols-3', 4: 'grid-cols-2 sm:grid-cols-4' }[
    columns
  ];
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel ?? name}
      aria-invalid={invalid || undefined}
      className={cx('grid gap-2', cols)}
    >
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={o.disabled}
            title={o.hint}
            onClick={() => onChange(o.value)}
            className={cx(
              'min-h-12 rounded-lg px-3 py-2 text-sm font-medium ring-1 transition-colors',
              selected
                ? 'bg-brand-700 text-white ring-brand-700'
                : invalid
                  ? 'bg-white text-slate-800 ring-red-400'
                  : 'bg-white text-slate-800 ring-slate-300 hover:bg-brand-50',
              o.disabled && 'cursor-not-allowed opacity-50',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
