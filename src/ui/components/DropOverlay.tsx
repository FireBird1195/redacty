/** Covers the window while files are dragged over it, and says what dropping them will do. */
export function DropOverlay({ title, line }: { title: string; line: string }) {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-[60] flex items-center justify-center bg-night/80 p-6">
      <div className="marching flex flex-col items-center gap-2 px-10 py-12 text-center text-case-ink shadow-[0_20px_40px_rgb(0_0_0/0.4)]">
        <p className="text-[32px] font-extrabold tracking-[-0.03em]">{title}</p>
        <p className="inline-flex items-center gap-2 font-semibold text-teal">
          <span className="size-2 rounded-full bg-teal" />
          {line}
        </p>
      </div>
    </div>
  );
}
