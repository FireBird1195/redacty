import type { ReactNode } from 'react';

/**
 * Small pieces of the case-file look: label-maker tags, rubber stamps,
 * sticky notes and the paper clip. Stamps, clips and tilts are decoration,
 * so they are hidden from screen readers; the words they carry are said
 * elsewhere in plain text.
 */

/** Black label-maker tape above a heading, e.g. "Exhibit A · How it works". */
export function Tag({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <p className={`tw-label inline-block bg-case-ink px-2.5 py-1 text-[11px] text-cream ${className}`}>{children}</p>
  );
}

export function Stamp({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <span aria-hidden className={`stamp pointer-events-none select-none ${/\bhidden\b/.test(className) ? '' : 'inline-block'} ${className}`}>
      {children}
    </span>
  );
}

/** A yellow sticky note, slightly turned. Its text is real content. */
export function Sticky({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`bg-sticky px-4 py-3 font-mono text-[14px] leading-snug text-case-ink shadow-[2px_4px_10px_rgb(0_0_0/0.25)] ${className}`}
    >
      {children}
    </div>
  );
}

export function PaperClip({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 64" className={`pointer-events-none ${className}`} fill="none">
      <path
        d="M7 18V46a5 5 0 0 0 10 0V12a9 9 0 0 0-18 0v38a13 13 0 0 0 26 0"
        transform="translate(1 2)"
        stroke="#a3a3a3"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** A sheet of cream paper with a dark spine on the left, like the PDF's exhibits. */
export function Sheet({ children, className = '', id, labelledBy }: { children: ReactNode; className?: string; id?: string; labelledBy?: string }) {
  return (
    <section
      id={id}
      aria-labelledby={labelledBy}
      className={`relative bg-cream text-case-ink shadow-[0_2px_0_rgb(0_0_0/0.2),0_20px_40px_rgb(0_0_0/0.35)] ${className}`}
    >
      <span aria-hidden className="absolute top-6 bottom-6 left-3 w-[3px] bg-case-ink sm:left-4" />
      <div className="px-7 py-8 sm:px-10 sm:py-10">{children}</div>
    </section>
  );
}

/** One row of an index card: a typewriter label and its value. */
export function CardRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="dash-rule grid grid-cols-[96px_minmax(0,1fr)] gap-4 py-3 sm:grid-cols-[120px_minmax(0,1fr)]">
      <dt className="tw-label pt-1 text-[11px] text-case-ink-2">{label}</dt>
      <dd className="text-[16px] leading-snug">{children}</dd>
    </div>
  );
}

/** A filled teal circle with a tick. */
export function Tick() {
  return (
    <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-full bg-teal text-cream">
      <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3.5 8.5l3 3 6-7" />
      </svg>
    </span>
  );
}

