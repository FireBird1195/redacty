/**
 * Shared class names for the design system, so every button, card and badge
 * looks and behaves the same. Kept as strings (not components) so they can be
 * applied to <button>, <a> and <label> alike.
 */
const base =
  'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 select-none';

export const btn = {
  /** Main action on a screen: yellow. One per area. */
  primary: `${base} bg-byte px-4 py-2 text-void hover:bg-byte-strong active:translate-y-px`,
  /** Secondary action: outlined. */
  secondary: `${base} px-3.5 py-2 text-ink ring-1 ring-line hover:bg-navy-3 hover:ring-navy-3`,
  /** Quiet action in toolbars. */
  ghost: `${base} px-2.5 py-1.5 text-muted hover:bg-navy-3 hover:text-ink disabled:hover:bg-transparent`,
  /** Per-row "Redact": outlined in yellow so a long list isn't a wall of yellow. */
  redact: `${base} px-3.5 py-2 text-byte ring-1 ring-byte/60 hover:bg-byte hover:text-void`,
  /** Destructive confirmation. */
  danger: `${base} bg-danger px-4 py-2 text-void hover:brightness-110`,
  /** Square icon button. */
  icon: `${base} size-9 text-lg text-muted hover:bg-navy-3 hover:text-ink disabled:hover:bg-transparent`,
  small: 'px-2.5 py-1 text-xs',
};

export const card = 'rounded-[var(--radius-card)] bg-navy ring-1 ring-line';

export const badge = {
  neutral: 'inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium bg-navy-3 text-muted',
  info: 'inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium bg-cyan/15 text-cyan',
  ok: 'inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium bg-ok/15 text-ok',
  warn: 'inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium bg-byte/15 text-byte',
  danger: 'inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium bg-danger/15 text-danger',
};

export const notice = {
  info: 'rounded-lg bg-cyan/10 p-3 text-sm text-ink ring-1 ring-cyan/30',
  warn: 'rounded-lg bg-byte/10 p-3 text-sm text-ink ring-1 ring-byte/40',
  danger: 'rounded-lg bg-danger/10 p-3 text-sm text-ink ring-1 ring-danger/50',
  ok: 'rounded-lg bg-ok/10 p-3 text-sm text-ink ring-1 ring-ok/40',
};
