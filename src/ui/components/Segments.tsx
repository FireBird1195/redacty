import { useId } from 'react';
import { Icon } from '../Icon';
import { fieldLabel } from '../kit';

interface Props<T extends string> {
  label: string;
  /** Undefined: none of them, for now. */
  value: T | undefined;
  options: [value: T, label: string][];
  onPick: (value: T) => void;
  /** On a dark strip, under what it changes: taller, no visible label, and a tick as well as the fill. */
  strip?: boolean;
}

/** Two or three choices in one field, all in view. */
export function Segments<T extends string>({ label, value: picked, options, onPick, strip = false }: Props<T>) {
  const name = useId();
  return (
    <fieldset className={strip ? 'w-full max-w-sm' : ''}>
      <legend className={strip ? 'sr-only' : fieldLabel}>{label}</legend>
      <div className={`flex ${strip ? 'h-12' : 'h-10'} gap-0.5 rounded-[var(--radius-ctl)] bg-paper p-[3px] ring-1 ring-rule-strong ring-inset`}>
        {options.map(([value, text]) => (
          <label
            key={value}
            className="relative flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-[2px] px-2 text-[14px] font-medium whitespace-nowrap hover:bg-shade has-checked:bg-ink has-checked:text-paper has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-link motion-safe:transition-colors"
          >
            <input type="radio" name={name} value={value} checked={picked === value} onChange={() => onPick(value)} className="absolute inset-0 size-full cursor-pointer appearance-none outline-none" />
            {strip && picked === value && <Icon name="check" className="pop size-[18px] shrink-0" />}
            {text}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
