import { useEffect, useState } from 'react';

/**
 * A cookie banner that isn't one. Redacty sets no cookies, so there is
 * nothing to accept; this just says so, once, with a smile. Closing it is
 * remembered only until the tab closes (in memory), because remembering it
 * any longer would need exactly the kind of storage it's joking about.
 */
let closedThisVisit = false;

export function CookieNote() {
  const [open, setOpen] = useState(false);

  // It turns up once the visitor starts reading down the page, never over
  // the drop box they came for.
  useEffect(() => {
    if (closedThisVisit) return;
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
    setOpen(false);
  };

  return (
    <aside
      aria-label="About cookies"
      data-testid="cookie-note"
      className="cookie-in fixed inset-x-3 bottom-3 z-40 rounded-xl bg-cream p-4 text-case-ink shadow-[0_18px_48px_rgb(0_0_0/0.5)] sm:inset-x-auto sm:bottom-6 sm:left-6 sm:w-[360px]"
    >
      <div className="flex gap-3">
        <CookieIcon />
        <div className="min-w-0">
          <p className="text-[17px] leading-tight font-extrabold">No cookie banner. Seriously.</p>
          <p className="mt-1.5 text-[15px] leading-snug">
            We don't use cookies, so there's nothing to accept. We like ours dunked in a milkshake, not stuffed in your browser.
          </p>
          <p className="mt-1.5 text-[13px] leading-snug text-case-ink/70">We won't even remember you closed this. That would need a cookie.</p>
        </div>
      </div>
      <div className="mt-3 flex justify-end">
        <button type="button" onClick={close} className="rounded-md bg-case-ink px-4 py-2 text-[15px] font-bold text-cream hover:brightness-125">
          Fair enough
        </button>
      </div>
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
