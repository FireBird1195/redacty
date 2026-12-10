import { BRAND } from '../../brand';

/**
 * The wordmark is itself redacted: the first three letters in ink, the rest
 * under a solid black bar. The bar is the product, so it is the brand too.
 * Screen readers get the full name.
 */
export function Wordmark({ className = '' }: { className?: string }) {
  const shown = BRAND.name.slice(0, 3);
  const hidden = BRAND.name.slice(3);
  return (
    <span className={`inline-flex items-baseline text-[19px] font-bold tracking-[-0.01em] ${className}`} aria-label={BRAND.name} role="img">
      <span aria-hidden>{shown}</span>
      <span aria-hidden className="relative">
        <span className="invisible">{hidden}</span>
        <span className="absolute inset-x-0 top-[0.18em] bottom-[0.08em] bg-redact" />
      </span>
    </span>
  );
}

/** The bar alone, used as an empty-state mark and a progress fill. */
export function Bar({ className = '' }: { className?: string }) {
  return <span aria-hidden className={`inline-block bg-redact ${className}`} />;
}
