/**
 * While the file is read: a page being scanned, so the wait reads as work
 * happening on this device (and says nothing is uploaded, which is true).
 */
export function Opening({ fileName }: { fileName: string }) {
  return (
    <div role="status" aria-live="polite" className="flex items-center gap-5">
      <div aria-hidden className="relative h-20 w-16 shrink-0 overflow-hidden border-2 border-case-ink bg-white">
        <div className="mx-2 mt-3 h-1.5 w-8 bg-case-ink" />
        <div className="mx-2 mt-2 h-1 w-10 bg-case-ink/25" />
        <div className="mx-2 mt-1.5 h-1 w-9 bg-case-ink/25" />
        <div className="mx-2 mt-1.5 h-1 w-10 bg-case-ink/25" />
        <div className="mx-2 mt-1.5 h-1 w-7 bg-case-ink/25" />
        <div className="scan-line absolute inset-x-0 top-1/2 h-0.5 bg-stamp shadow-[0_0_8px_2px_rgb(179_38_30/0.45)]" />
      </div>
      <div className="min-w-0">
        <p className="text-[18px] leading-snug">
          Opening <span className="font-semibold [overflow-wrap:anywhere]">{fileName}</span>…
        </p>
        <p className="mt-1 text-[15px] text-teal">Reading it on this device. Nothing is uploaded.</p>
      </div>
    </div>
  );
}
