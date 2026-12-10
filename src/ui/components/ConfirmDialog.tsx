import { useEffect, useRef } from 'react';
import { btn, card } from '../kit';

interface Props {
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Asks before anything that throws work away (Clear all, closing with boxes).
 * Focus starts on "Keep working" so a stray Enter never discards anything.
 */
export function ConfirmDialog({ title, body, confirmLabel, onConfirm, onCancel }: Props) {
  const keep = useRef<HTMLButtonElement>(null);
  // The latest onCancel, read through a ref so the key listener is added once.
  // (Re-adding it on every render could drop an Escape press mid-dispatch.)
  const cancel = useRef(onCancel);
  useEffect(() => {
    cancel.current = onCancel;
  });
  useEffect(() => {
    keep.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancel.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-void/70 p-0 sm:items-center sm:p-4" role="presentation" onClick={onCancel}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-body"
        onClick={(e) => e.stopPropagation()}
        className={`${card} w-full max-w-sm rounded-b-none p-5 shadow-2xl sm:rounded-b-[var(--radius-card)]`}
      >
        <h2 id="confirm-title" className="text-lg font-semibold">
          {title}
        </h2>
        <p id="confirm-body" className="mt-2 text-sm text-muted">
          {body}
        </p>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button ref={keep} type="button" onClick={onCancel} className={btn.secondary}>
            Keep working
          </button>
          <button type="button" onClick={onConfirm} className={btn.danger}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
