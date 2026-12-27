import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../Icon';
import { openingExternalApp } from '../../lib/leaveGuard';
import { Backdrop } from './Backdrop';

type App = 'whatsapp' | 'gmail' | 'email';

interface Props {
  /** The redacted output, already verified. Never the original. */
  file: File;
  /** Saves the file to the browser's downloads (the parent's Download button does the same). */
  onSave: () => void;
  /** What happened and what to do next, shown by the parent under the title. */
  onHint: (hint: ReactNode) => void;
}

const SUBJECT = 'Document (private details blacked out)';
const BODY = "Hi,\n\nI've attached the document. Private details have been blacked out.\n";
/** Opens the mail app with a subject and note only: no file details. */
const MAILTO = `mailto:?subject=${encodeURIComponent(SUBJECT)}&body=${encodeURIComponent(BODY)}`;

/**
 * "Send it" on the finished screen: one share icon next to Download.
 *
 * A web page can't drop a file straight into WhatsApp or Gmail. The only way
 * that carries the file is the device's own share menu (Web Share), which
 * phones have. So:
 *  - on a phone that can share files, the icon opens that menu with the
 *    redacted PDF attached, and WhatsApp, Gmail and the rest are listed there;
 *  - elsewhere, the icon opens a small menu of apps. Each saves the file and
 *    opens the app, then says where to attach it from. "More" appears
 *    whenever the device menu exists.
 *
 * Redacty itself sends nothing: opening WhatsApp or Gmail is a normal link,
 * and the address and message carry no file details.
 */
export function ShareBar({ file, onSave, onHint: setHint }: Props) {
  const canShareFiles = useMemo(() => {
    try {
      return typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
    } catch {
      return false;
    }
  }, [file]);
  const phone = useMemo(() => typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches, []);
  const [menuFailed, setMenuFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  // The app menu closes on a tap outside it, or Escape.
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', away);
    // On window, so it runs before the finished screen's own Escape (which closes it).
    window.addEventListener('keydown', esc, true);
    return () => {
      document.removeEventListener('pointerdown', away);
      window.removeEventListener('keydown', esc, true);
    };
  }, [open]);

  async function openShareMenu() {
    try {
      await navigator.share({ files: [file], title: file.name });
      setHint('Shared. Only the redacted copy went out.');
    } catch (err) {
      // Closing the menu without picking an app is not an error.
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setMenuFailed(true);
      setOpen(true);
      setHint("Your device's share menu didn't open. Pick an app instead.");
    }
  }

  function openApp(app: App) {
    setOpen(false);
    onSave();
    const where = <span className="font-semibold">{file.name}</span>;
    if (app === 'whatsapp') {
      window.open(phone ? 'https://api.whatsapp.com/send' : 'https://web.whatsapp.com/', '_blank', 'noopener,noreferrer');
      setHint(<>Saved {where} to your downloads. In WhatsApp, open a chat, tap the + or paperclip, choose Document and pick it.</>);
    } else if (app === 'gmail') {
      const q = new URLSearchParams({ view: 'cm', fs: '1', su: SUBJECT, body: BODY });
      window.open(`https://mail.google.com/mail/?${q}`, '_blank', 'noopener,noreferrer');
      setHint(<>Saved {where} to your downloads. In the Gmail draft, click the paperclip and pick it.</>);
    } else {
      // Save first, then hand over to the mail app a moment later: some
      // browsers drop one of the two if both happen in the same instant.
      openingExternalApp();
      window.setTimeout(() => {
        openingExternalApp();
        window.location.href = MAILTO;
      }, 400);
      setHint(<>Saved {where} to your downloads. Attach it to the email that opens.</>);
    }
  }

  const useMenu = phone && canShareFiles && !menuFailed;

  return (
    <div ref={wrap} className="relative" data-testid="share">
      <button
        type="button"
        aria-label="Send it"
        data-tip="Send it: WhatsApp, Gmail, email"
        aria-haspopup={useMenu ? undefined : 'true'}
        aria-expanded={useMenu ? undefined : open}
        onClick={() => (useMenu ? void openShareMenu() : setOpen((o) => !o))}
        data-testid="share-button"
        className="grid size-10 place-items-center rounded-full bg-chalk/10 text-ink ring-1 ring-chalk/25 ring-inset hover:bg-chalk/20 active:translate-y-px"
      >
        <Icon name="share" className="size-5" />
      </button>
      {open && <Backdrop onClose={() => setOpen(false)} className="z-40" />}
      {open && (
        <div
          role="group"
          aria-labelledby="share-title"
          className="fade-in absolute top-full left-1/2 z-50 mt-2 w-max -translate-x-1/2 rounded-xl bg-night p-3 max-ed:-right-11 max-ed:left-auto max-ed:translate-x-0 shadow-[0_18px_48px_rgb(0_0_0/0.55)] ring-1 ring-chalk/20"
        >
          <h3 id="share-title" className="tw-label text-ink-2">
            Send it
          </h3>
          <ul className="mt-2 flex gap-x-4 max-ed:gap-x-1">
            <li>
              <Tile label="WhatsApp" onClick={() => openApp('whatsapp')} mark={<Mark app="whatsapp" className="size-12" />} />
            </li>
            <li>
              <Tile label="Gmail" onClick={() => openApp('gmail')} mark={<Mark app="gmail" className="size-12" />} />
            </li>
            <li>
              <Tile label="Email" onClick={() => openApp('email')} mark={<Mark app="email" className="size-12" />} />
            </li>
            {canShareFiles && !menuFailed && (
              <li>
                <Tile
                  label="More"
                  onClick={() => {
                    setOpen(false);
                    void openShareMenu();
                  }}
                  mark={
                    <span className="grid size-12 place-items-center rounded-full bg-chalk/15 text-ink">
                      <Icon name="share" className="size-[22px]" />
                    </span>
                  }
                />
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

const tileClass =
  'flex w-16 flex-col items-center gap-1.5 rounded-lg text-[13px] font-medium text-ink outline-offset-4 hover:[&>span:first-child]:brightness-110 active:translate-y-px';

function Tile({ label, onClick, mark }: { label: string; onClick: () => void; mark: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={tileClass}>
      {mark}
      <span>{label}</span>
    </button>
  );
}

/** App marks, from Simple Icons (CC0). */
const WHATSAPP =
  'M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z';
const GMAIL =
  'M24 5.457v13.909c0 .904-.732 1.636-1.636 1.636h-3.819V11.73L12 16.64l-6.545-4.91v9.273H1.636A1.636 1.636 0 0 1 0 19.366V5.457c0-2.023 2.309-3.178 3.927-1.964L5.455 4.64 12 9.548l6.545-4.91 1.528-1.145C21.69 2.28 24 3.434 24 5.457z';

function Mark({ app, className }: { app: App; className: string }) {
  if (app === 'email') {
    return (
      <span className={`grid place-items-center rounded-full bg-cream text-case-ink ${className}`}>
        <Icon name="mail" className="size-[55%]" />
      </span>
    );
  }
  const whatsapp = app === 'whatsapp';
  return (
    <span className={`grid place-items-center rounded-full ${whatsapp ? 'bg-[#25d366] text-white' : 'bg-white text-[#ea4335]'} ${className}`}>
      <svg aria-hidden viewBox="0 0 24 24" fill="currentColor" className="size-[52%]">
        <path d={whatsapp ? WHATSAPP : GMAIL} />
      </svg>
    </span>
  );
}
