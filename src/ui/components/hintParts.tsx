/** What the hints over a page share (DrawHint.tsx, SelectHint.tsx). */
export function HintCaption({ top, children }: { top: number; children: string }) {
  return (
    <p
      style={{ top }}
      className="fade-in absolute left-1/2 w-max max-w-[90%] -translate-x-1/2 rounded-full bg-case-ink px-4 py-2 text-center text-[14px] leading-snug font-semibold text-cream shadow-[0_6px_16px_rgb(0_0_0/0.3)]"
    >
      {children}
    </p>
  );
}

/** The tip sits at the element's top-left corner, so translate() puts it on the point. */
export function CursorIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-7 drop-shadow-[0_2px_3px_rgb(0_0_0/0.35)]">
      <path d="M2 2 L2 19 L7 14.5 L10.5 22 L13.5 20.6 L10 13.2 L16.5 13.2 Z" fill="#1d1a17" stroke="#fff" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

/** A pointing finger; its fingertip is at the element's top-left corner. */
export function FingerIcon() {
  return (
    <svg viewBox="0 0 40 48" className="-mt-1 -ml-3 h-12 w-10 drop-shadow-[0_2px_3px_rgb(0_0_0/0.35)]">
      <path
        d="M10 26 V7 a3.5 3.5 0 0 1 7 0 V20 a3.5 3.5 0 0 1 7 0 V22 a3.5 3.5 0 0 1 7 0 V24 a3.5 3.5 0 0 1 7 0 V33 c0 7 -5 12 -12 12 h-3 c-5 0 -8 -2 -11 -6 L4 30 a3.5 3.5 0 0 1 6 -4 z"
        fill="#fff"
        stroke="#1d1a17"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** The text cursor; its middle is at the element's top-left corner. */
export function TextCursorIcon() {
  return (
    <svg viewBox="0 0 16 24" className="-mt-[15px] -ml-[10px] h-[30px] w-5 drop-shadow-[0_2px_3px_rgb(0_0_0/0.35)]">
      <path d="M4 2.5 q4 0 4 3 q0 -3 4 -3 M8 5.5 V18.5 M4 21.5 q4 0 4 -3 q0 3 4 3" fill="none" stroke="#fff" strokeWidth="4.5" strokeLinecap="round" />
      <path d="M4 2.5 q4 0 4 3 q0 -3 4 -3 M8 5.5 V18.5 M4 21.5 q4 0 4 -3 q0 3 4 3" fill="none" stroke="#1d1a17" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
