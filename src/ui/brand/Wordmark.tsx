import { BRAND } from '../../brand';

/**
 * The wordmark shows the whole name, with the second half inside a black
 * redaction bar: white letters and a dotted outline, like a box that has
 * been marked but you can still see what it covers. Screen readers get the
 * name as one word.
 */
export function Wordmark({ className = '' }: { className?: string }) {
  const shown = BRAND.name.slice(0, 3);
  const hidden = BRAND.name.slice(3);
  return (
    <span className={`inline-flex items-center text-[19px] leading-none font-extrabold tracking-[-0.01em] ${className}`} aria-label={BRAND.name} role="img">
      <span aria-hidden>{shown}</span>
      <span aria-hidden className="ml-[0.06em] rounded-[2px] bg-redact px-[3px] py-[3px]">
        <span className="block rounded-[1px] border border-dashed border-white/80 px-[0.18em] pt-[0.1em] pb-[0.14em] text-white">{hidden}</span>
      </span>
    </span>
  );
}

/** The wordmark on its cream card, the same everywhere it appears (top of the page, footer, editor). */
export function LogoChip({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center rounded-sm bg-cream px-2 py-1.5 text-case-ink ${className}`}>
      <Wordmark />
    </span>
  );
}

/** The bar alone, used as an empty-state mark and a progress fill. */
export function Bar({ className = '' }: { className?: string }) {
  return <span aria-hidden className={`inline-block bg-redact ${className}`} />;
}
