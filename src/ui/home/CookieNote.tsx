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

  // It turns up once the visitor starts reading down the page, never over
  // the drop box they came for.
  useEffect(() => {
    if (wasClosed()) return;
    const onScroll = () => {
      if (window.scrollY > window.innerHeight * 0.6) {
        setOpen(true);
        window.removeEventListener('scroll', onScroll);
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
      className="cookie-in fixed cursor-pointer inset-x-3 bottom-3 z-40 rounded-xl bg-cream p-4 text-case-ink shadow-[0_18px_48px_rgb(0_0_0/0.5)] sm:inset-x-auto sm:bottom-6 sm:left-6 sm:w-[360px]"
    >
      <div className="flex gap-3">
        <CookieIcon />
        <div className="min-w-0">
          <p className="text-[17px] leading-tight font-extrabold">No cookie banner. Seriously.</p>
          <p className="mt-1.5 text-[15px] leading-snug">
            We don't use cookies, so there's nothing to accept. We like ours dunked in a milkshake, not stuffed in your browser.
          </p>
          <p className="mt-1.5 text-[13px] leading-snug text-case-ink/70">We won't even remember you closed this once the tab is gone. That would need a cookie.</p>
        </div>
      </div>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          close();
        }}
        className="mt-4 block w-full rounded-lg bg-case-ink py-3 text-[16px] font-bold text-cream hover:brightness-125"
      >
        Fair enough
      </button>
    </aside>
  );
}

/** A round biscuit with a bite out of it. */
function CookieIcon() {
  return (
    <svg aria-hidden viewBox="0 0 48 48" className="size-11 shrink-0">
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
