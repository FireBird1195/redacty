/**
 * The popups for opening files: too many at once, a locked file, a file that
 * won't open, and "all files, or just this one?". Each is a sheet
 * of paper put down on the desk, over the page it is about.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { MAX_FILES } from '../../lib/limits';
import { describeLoadError } from '../../pdf/loadErrors';
import type { LoadErrorKind } from '../../types/pdf';
import { Backdrop, BEHIND } from '../components/Backdrop';
import { btn } from '../kit';
import { useFocusTrap } from '../useFocusTrap';
import { BlankPage } from './FilePreviews';

const sheet = 'sheet-in w-full bg-paper p-6 shadow-[0_24px_60px_rgb(0_0_0/0.5)] border-t-[6px]';

/** Covers everything and keeps focus: for a question that must be answered first. */
function Modal({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useFocusTrap(box, { onEscape: onClose });
  return (
    <div className={`fixed inset-0 z-50 flex items-end justify-center bg-night/80 sm:items-center sm:p-4 ${BEHIND}`} role="presentation" onClick={onClose}>
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={label}
        onClick={(e) => e.stopPropagation()}
        className={`${sheet} max-h-[92vh] max-w-md overflow-y-auto border-manila`}
      >
        {children}
      </div>
    </div>
  );
}

const Title = ({ id, children }: { id: string; children: ReactNode }) => (
  <h2 id={id} className="text-[22px] leading-tight font-bold tracking-[-0.012em]">
    {children}
  </h2>
);

export function TooManyFiles({ count, onFirst, onClose }: { count: number; onFirst: () => void; onClose: () => void }) {
  return (
    <Modal label="many-title" onClose={onClose}>
      <Title id="many-title">That's {count} files</Title>
      <p className="mt-2 text-ink-2">Redacty opens up to {MAX_FILES} at a time, so your browser doesn't run out of memory. You can do the rest after.</p>
      <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onClose} className={btn.quiet}>
          Cancel
        </button>
        <button type="button" onClick={onFirst} className={btn.primary}>
          Open the first {MAX_FILES}
        </button>
      </div>
    </Modal>
  );
}

/** "Redact all 12 files, or just this one?" */
export function RedactAllChoice({ count, onAll, onOne, onClose }: { count: number; onAll: () => void; onOne: () => void; onClose: () => void }) {
  return (
    <Modal label="all-title" onClose={onClose}>
      <div aria-hidden className="mb-5 flex justify-center gap-3">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className="relative block h-[76px] w-[54px] overflow-hidden shadow-[0_2px_8px_rgb(0_0_0/0.25)]">
            <BlankPage />
            <span className="absolute top-[28%] left-[12%] h-[9%] w-[62%] bg-hl" />
            <span className="absolute top-[52%] left-[12%] h-[9%] w-[48%] bg-hl" />
            <span className="sweep-page absolute top-[28%] left-[12%] h-[9%] w-[62%] bg-redact" style={{ '--i': i } as CSSProperties} />
            <span className="sweep-page absolute top-[52%] left-[12%] h-[9%] w-[48%] bg-redact" style={{ '--i': i } as CSSProperties} />
          </span>
        ))}
      </div>
      <Title id="all-title">Redact all {count} files, or just this one?</Title>
      <p className="mt-2 text-ink-2">
        We hide the same spots in the files that look like this one. Anything we're not sure about stays yellow for you to check. You can undo it.
      </p>
      <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onOne} className={btn.secondary}>
          Just this one
        </button>
        <button type="button" onClick={onAll} className={btn.gold}>
          All {count} files
        </button>
      </div>
    </Modal>
  );
}

/**
 * "Redact all files" when some suggestions in this file are still open: the
 * person may have left them visible on purpose, so nothing extra is hidden
 * without asking.
 */
export function SpotsChoice({ spots, open, layout, files, onChosen, onEverything, onClose }: { spots: number; open: number; layout?: string; files: number; onChosen: () => void; onEverything: () => void; onClose: () => void }) {
  const these = spots === 1 ? 'the 1 spot' : `the ${spots} spots`;
  return (
    <Modal label="spots-title" onClose={onClose}>
      <Title id="spots-title">What should we hide in all {files} files?</Title>
      <p className="mt-2 text-ink-2">
        {layout ? `Your layout "${layout}" has ${spots === 1 ? '1 spot' : `${spots} spots`}` : `You've hidden ${spots === 1 ? '1 spot' : `${spots} spots`} in this file`}. {open === 1 ? '1 more suggestion is' : `${open} more suggestions are`} still visible.
      </p>
      <div className="mt-6 flex flex-col gap-2">
        <button type="button" onClick={onChosen} className={`${btn.gold} h-11`}>
          Only {these} {layout ? 'in my layout' : 'I chose'}
        </button>
        <button type="button" onClick={onEverything} className={`${btn.secondary} h-11`}>
          Those and the {open === 1 ? 'other suggestion' : `other ${open} suggestions`}
        </button>
      </div>
      <p className="mt-3 text-[13px] text-ink-2">You can undo it for all files at once.</p>
    </Modal>
  );
}

/**
 * Over the page of the file it's about. Not modal: with several files, the
 * previews and the arrows still work, so one locked file never blocks the rest.
 * (The strip of files is at z-21: over the darkening, under the popup.)
 * Phones: a tap outside puts it away, and a button in its place brings it back
 * as it was, so a stray tap never loses a half-typed password.
 */
function OverPage({ label, back, alert = false, tone = 'manila', shake, children }: { label: string; /** On the button that brings it back. */ back: string; alert?: boolean; tone?: 'manila' | 'stamp'; shake?: number; children: ReactNode }) {
  const [away, setAway] = useState(false);
  return (
    <div data-over-page className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-y-auto p-4">
      {away ? (
        <button type="button" onClick={() => setAway(false)} className={`${btn.gold} fade-in pointer-events-auto z-22 h-12 shadow-[0_8px_24px_rgb(0_0_0/0.4)]`}>
          {back}
        </button>
      ) : (
        <Backdrop onClose={() => setAway(true)} className="pointer-events-auto z-20" />
      )}
      <div
        role={alert ? 'alertdialog' : 'dialog'}
        aria-labelledby={label}
        aria-describedby={`${label}-more`}
        className={`${sheet} ${away ? 'hidden' : 'relative z-22'} pointer-events-auto max-w-md ${tone === 'stamp' ? 'border-stamp' : 'border-manila'}`}
      >
        {/* A new key restarts the shake for each wrong try. */}
        <div key={shake} className={shake ? 'shake' : ''}>
          {children}
        </div>
      </div>
    </div>
  );
}

interface UnlockProps {
  fileName: string;
  wrongTries: number;
  several: boolean;
  onSubmit: (password: string) => void;
  /** Next file, or home when there is only one. */
  onSkip: () => void;
}

export function UnlockPopup({ fileName, wrongTries, several, onSubmit, onSkip }: UnlockProps) {
  const [password, setPassword] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const wrong = wrongTries > 0;
  const msg = describeLoadError(wrong ? 'password-incorrect' : 'password-required');
  useEffect(() => {
    input.current?.focus({ preventScroll: true });
    input.current?.select();
  }, [wrongTries]);
  return (
    <OverPage label="unlock-title" back="Enter the password" shake={wrongTries}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (password) onSubmit(password);
        }}
      >
        <h2 id="unlock-title" role={wrong ? 'alert' : undefined} className={`text-[20px] leading-tight font-bold ${wrong ? 'text-error' : ''}`}>
          {msg.title}
        </h2>
        <p id="unlock-title-more" className="mt-1.5 text-ink-2">
          {msg.detail}
        </p>
        <p className="mt-1 truncate font-mono text-[13px] text-ink-2">{fileName}</p>
        <label className="mt-5 block text-sm font-semibold" htmlFor="pdf-password">
          Password
        </label>
        <input
          ref={input}
          id="pdf-password"
          type="password"
          autoComplete="off"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          aria-invalid={wrong}
          className="mt-1 h-10 w-full rounded-[var(--radius-ctl)] border border-rule-strong bg-white px-3 focus:border-link focus:outline-2 focus:outline-link aria-[invalid=true]:border-error"
        />
        <p className="mt-2 text-sm text-ink-2">
          It's used only in this tab. It isn't stored or sent.
          {several && ' Other locked files with the same one unlock too.'}
        </p>
        <div className="mt-5 flex flex-row-reverse gap-2">
          <button type="submit" className={btn.primary}>
            Open
          </button>
          <button type="button" onClick={onSkip} className={btn.secondary}>
            {several ? 'Skip for now' : 'Cancel'}
          </button>
        </div>
      </form>
    </OverPage>
  );
}

interface ProblemProps {
  kind: LoadErrorKind;
  fileName: string;
  /** With several files: go on, or take it out. */
  onNext?: () => void;
  onRemove?: () => void;
  /** With one file: pick another. */
  onChoose: () => void;
}

export function ProblemPopup({ kind, fileName, onNext, onRemove, onChoose }: ProblemProps) {
  const { title, detail } = describeLoadError(kind);
  const main = useRef<HTMLButtonElement>(null);
  useEffect(() => main.current?.focus({ preventScroll: true }), []);
  return (
    <OverPage label="problem-title" back="What’s wrong with this file?" alert tone="stamp">
      <div className="flex items-start gap-4">
        <TornPage />
        <div role="alert" className="min-w-0 flex-1">
          <h2 id="problem-title" className="text-[20px] leading-tight font-bold">
            {title}
          </h2>
          <p id="problem-title-more" className="mt-1.5 text-ink-2">
            {detail}
          </p>
          <p className="mt-1.5 truncate font-mono text-[13px] text-ink-2">{fileName}</p>
        </div>
      </div>
      <div className="mt-5 flex flex-row-reverse flex-wrap gap-2">
        {onNext ? (
          <>
            <button ref={main} type="button" onClick={onNext} className={btn.primary}>
              Next file
            </button>
            <button type="button" onClick={onRemove} className={btn.secondary}>
              Remove from list
            </button>
          </>
        ) : (
          <button ref={main} type="button" onClick={onChoose} className={btn.primary}>
            Choose another file
          </button>
        )}
      </div>
    </OverPage>
  );
}

const TornPage = () => (
  <svg aria-hidden viewBox="0 0 48 60" className="mt-0.5 h-[60px] w-12 shrink-0">
    <path d="M4 2h40v24l-7 5-7-6-8 7-9-6-9 5V2Z" fill="#fff" stroke="#1d1a17" strokeWidth="2" strokeLinejoin="round" />
    <path d="M4 38l9-5 9 6 8-7 7 6 7-5v25H4V38Z" fill="#fff" stroke="#1d1a17" strokeWidth="2" strokeLinejoin="round" transform="rotate(5 24 46)" />
    <path d="M11 11h20M11 17h26M12 48h18" stroke="#1d1a17" strokeOpacity="0.4" strokeWidth="2.5" />
  </svg>
);
