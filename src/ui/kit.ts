/**
 * Shared class names, so every button and field looks and behaves the same.
 * Strings rather than components, so they work on <button>, <a> and <label>.
 */
const base =
  'inline-flex items-center justify-center gap-2 rounded-[var(--radius-ctl)] font-medium whitespace-nowrap select-none disabled:cursor-not-allowed disabled:opacity-40';

export const btn = {
  /** The one main action on a screen: ink fill. */
  primary: `${base} h-9 bg-ink px-4 text-paper hover:bg-[#333]`,
  /** Everything else that matters: outlined. */
  secondary: `${base} h-9 bg-paper px-3.5 text-ink ring-1 ring-rule-strong ring-inset hover:bg-shade`,
  /** Toolbar actions. */
  quiet: `${base} h-9 px-2.5 text-ink hover:bg-shade disabled:hover:bg-transparent`,
  /** Destructive: red words, asks for confirmation elsewhere. */
  danger: `${base} h-9 bg-error px-4 text-paper hover:brightness-110`,
  /** Square icon-only button; always carries an aria-label. */
  icon: `${base} size-9 text-ink hover:bg-shade disabled:hover:bg-transparent`,
  small: 'h-7 px-2.5 text-[13px]',
};

/** A plain text link, blue and underlined like the rest of the web. */
export const link = 'text-link underline underline-offset-2 hover:no-underline';

export const notice = {
  info: 'border-l-4 border-rule-strong bg-shade px-3 py-2.5 text-sm',
  warn: 'border-l-4 border-hl-edge bg-hl/25 px-3 py-2.5 text-sm',
  error: 'border-l-4 border-error bg-error/5 px-3 py-2.5 text-sm',
};
