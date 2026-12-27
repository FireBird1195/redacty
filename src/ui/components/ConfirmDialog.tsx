import { useRef } from 'react';
import { btn } from '../kit';
import { useFocusTrap } from '../useFocusTrap';
import { BEHIND } from './Backdrop';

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
  const box = useRef<HTMLDivElement>(null);
  useFocusTrap(box, { onEscape: onCancel, initial: keep });

  return (
    <div className={`fixed inset-0 z-50 flex items-end justify-center bg-night/80 p-0 sm:items-center sm:p-4 ${BEHIND}`} role="presentation" onClick={onCancel}>
      <div
        ref={box}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-body"
        onClick={(e) => e.stopPropagation()}
        className="fade-in w-full max-w-sm border-t-[6px] border-stamp bg-paper p-5 shadow-[0_20px_48px_rgb(0_0_0/0.45)]"
      >
        <h2 id="confirm-title" className="text-lg font-bold tracking-[-0.012em]">
          {title}
        </h2>
        <p id="confirm-body" className="mt-2 text-ink-2">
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
