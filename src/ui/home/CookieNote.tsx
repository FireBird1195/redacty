import { useEffect, useState } from 'react';

/**
 * A cookie banner that isn't one. Redacty sets no cookies, so there is
 * nothing to accept; this just says so, once, with a smile.
 *
 * Closing it is remembered for this tab only (sessionStorage), so a refresh
 * doesn't bring it back, and the browser forgets it the moment the tab
 * closes. Nothing is kept on the device after that, and nothing is ever sent.
 * If storage is blocked (some private modes), it's remembered in memory.
 */
const KEY = 'redacty.cookie-note';
let closedThisVisit = false;

function wasClosed(): boolean {
  if (closedThisVisit) return true;
  try {
    return sessionStorage.getItem(KEY) === 'closed';
  } catch {
    return false;
  }
}

export function CookieNote() {
  const [open, setOpen] = useState(false);

  // Where it sits, from the bottom of the window (computers only, see below).
  const [lift, setLift] = useState(0);

  // It never covers the drop box people came for. On phones it slides up
  // once they start reading down the page. On computers it waits for the
  // questions near the end, whose wide margins have room for it, and rides
  // above the footer so the credits stay visible.
  useEffect(() => {
    if (wasClosed()) return;
    const wide = window.matchMedia('(min-width: 640px)').matches;
    const onScroll = () => {
      const h = window.innerHeight;
      if (wide) {
        const faq = document.getElementById('faq')?.getBoundingClientRect().top ?? 0;
        const footer = document.querySelector('footer')?.getBoundingClientRect().top ?? h;
        setLift(Math.max(0, h - footer));
        if (faq < h * 0.6) setOpen(true);
      } else if (window.scrollY > h * 0.6) {
        setOpen(true);
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  if (!open) return null;
  const close = () => {
    closedThisVisit = true;
    try {
      sessionStorage.setItem(KEY, 'closed');
    } catch {
      /* storage blocked: remembered for this visit only */
    }
    setOpen(false);
  };

  return (
    <aside
      aria-label="About cookies"
      data-testid="cookie-note"
      // A tap anywhere on it closes it; the button is there for keyboards and screen readers.
      onClick={close}
      style={lift ? { bottom: lift + 16 } : undefined}
      className="cookie-in fixed cursor-pointer inset-x-3 bottom-3 z-40 rounded-xl bg-cream p-4 text-case-ink shadow-[0_18px_48px_rgb(0_0_0/0.5)] sm:inset-x-auto sm:bottom-4 sm:left-4 sm:w-[270px] sm:p-3.5 sm:shadow-[0_10px_30px_rgb(0_0_0/0.4)]"
    >
      <div className="flex gap-3">
        <CookieIcon />
        <div className="min-w-0">
          <p className="text-[17px] leading-tight font-extrabold sm:text-[15px]">No cookie banner. Seriously.</p>
          <p className="mt-1.5 text-[15px] leading-snug sm:mt-1 sm:text-[13.5px]">
            We don't use cookies, so there's nothing to accept. We like ours dunked in a milkshake, not stuffed in your browser.
          </p>
          <p className="mt-1.5 text-[13px] leading-snug text-case-ink/70 sm:mt-1 sm:text-[12px]">We won't even remember you closed this once the tab is gone. That would need a cookie.</p>
        </div>
      </div>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          close();
        }}
        className="mt-4 block w-full rounded-lg bg-case-ink py-3 text-[16px] font-bold text-cream hover:brightness-125 sm:mt-3 sm:ml-auto sm:w-auto sm:px-4 sm:py-1.5 sm:text-[14px]"
      >
        Fair enough
      </button>
    </aside>
  );
}

/** A round biscuit with a bite out of it. */
function CookieIcon() {
  return (
    <svg aria-hidden viewBox="0 0 48 48" className="size-11 shrink-0 sm:size-8">
      <path
        d="M24 4a20 20 0 1 0 20 20 7 7 0 0 1-7-7 7 7 0 0 1-7-7 6 6 0 0 1-6-6z"
        fill="#d9a45b"
        stroke="#1d1a17"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <circle cx="16" cy="20" r="2.6" fill="#4a2c17" />
      <circle cx="24" cy="31" r="2.6" fill="#4a2c17" />
      <circle cx="14" cy="32" r="2" fill="#4a2c17" />
      <circle cx="32" cy="28" r="2.2" fill="#4a2c17" />
      <circle cx="22" cy="14" r="1.8" fill="#4a2c17" />
    </svg>
  );
}
