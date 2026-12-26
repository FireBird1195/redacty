/**
 * The popups for opening files: photos together or apart, a locked file, a
 * file that won't open, and "all files, or just this one?". Each is a sheet
 * of paper put down on the desk, over the page it is about.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { MAX_FILES, MAX_PAGES } from '../../lib/limits';
import { describeLoadError } from '../../pdf/loadErrors';
import type { LoadErrorKind } from '../../types/pdf';
import { btn } from '../kit';
import { useFocusTrap } from '../useFocusTrap';
import { BlankPage } from './FilePreviews';

const sheet = 'sheet-in w-full bg-paper p-6 shadow-[0_24px_60px_rgb(0_0_0/0.5)] border-t-[6px]';

/** Covers everything and keeps focus: for a question that must be answered first. */
function Modal({ label, onClose, wide = false, children }: { label: string; onClose: () => void; wide?: boolean; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useFocusTrap(box, { onEscape: onClose });
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-night/80 sm:items-center sm:p-4" role="presentation" onClick={onClose}>
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={label}
        onClick={(e) => e.stopPropagation()}
        className={`${sheet} max-h-[92vh] overflow-y-auto border-manila ${wide ? 'max-w-xl' : 'max-w-md'}`}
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

/** Several photos: one document, or a file each? The pictures move the way the choice works. */
export function PhotoChoice({ count, onOne, onSeparate, onClose }: { count: number; onOne: () => void; onSeparate: () => void; onClose: () => void }) {
  const tooMany = count > MAX_FILES;
  return (
    <Modal label="photos-title" onClose={onClose} wide>
      <Title id="photos-title">One PDF, or separate files?</Title>
      <p className="mt-1.5 text-ink-2">You picked {count} photos.</p>
      <div className="mt-5 grid grid-cols-2 gap-3">
        <Choice title="One PDF" line={count > MAX_PAGES ? `Up to ${MAX_PAGES} photos fit in one PDF.` : `${count === 2 ? 'Both' : `All ${count}`} together. You pick the page size at the end.`} onClick={onOne} disabled={count > MAX_PAGES}>
          <Photos className="pic-one" />
        </Choice>
        <Choice title="Separate files" line={tooMany ? `The first ${MAX_FILES}, a file each.` : 'Each comes back as its own photo.'} onClick={onSeparate}>
          <Photos className="pic-many" />
        </Choice>
      </div>
      <div className="mt-5 flex justify-end">
        <button type="button" onClick={onClose} className={btn.quiet}>
          Cancel
        </button>
      </div>
    </Modal>
  );
}

function Choice({ title, line, onClick, disabled, children }: { title: string; line: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex flex-col items-center gap-1 rounded-lg border-2 border-dashed border-ink/30 bg-manila/40 px-3 pt-5 pb-4 text-center transition-[border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-ink disabled:opacity-40"
    >
      {children}
      <span className="mt-3 text-[17px] font-bold">{title}</span>
      <span className="text-[14px] leading-snug text-ink-2">{line}</span>
    </button>
  );
}

function Photos({ className }: { className: string }) {
  return (
    <span aria-hidden className={`relative block h-[84px] w-[160px] ${className}`}>
      {['bg-teal', 'bg-gold', 'bg-stamp'].map((c) => (
        <span key={c} className="absolute top-2 left-14 block h-[66px] w-12 bg-white p-1 shadow-[0_2px_8px_rgb(0_0_0/0.3)]">
          <span className={`relative block h-8 overflow-hidden ${c}`}>
            <span className="absolute -bottom-2 left-1 size-5 rotate-45 bg-night/35" />
            <span className="absolute top-1 right-1 size-2 rounded-full bg-cream" />
          </span>
          <span className="mt-1.5 block h-1 w-8 bg-ink/40" />
          <span className="mt-1 block h-1 w-6 bg-ink/25" />
        </span>
      ))}
    </span>
  );
}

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
 * Over the page of the file it's about. Not modal: with several files, the
 * previews and the arrows still work, so one locked file never blocks the rest.
 */
function OverPage({ label, alert = false, tone = 'manila', shake, children }: { label: string; alert?: boolean; tone?: 'manila' | 'stamp'; shake?: number; children: ReactNode }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center overflow-y-auto p-4">
      <div
        role={alert ? 'alertdialog' : 'dialog'}
        aria-labelledby={label}
        aria-describedby={`${label}-more`}
        className={`${sheet} pointer-events-auto max-w-md ${tone === 'stamp' ? 'border-stamp' : 'border-manila'}`}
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
    <OverPage label="unlock-title" shake={wrongTries}>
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
    <OverPage label="problem-title" alert tone="stamp">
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
