import type { ExportProgress } from '../../types/export';
import { btn } from '../kit';

type What = 'pdf' | 'photo' | 'photos';
type Phase = ExportProgress['phase'];

/** What each stage says while it runs, once it's done, and to screen readers. */
const WORDS: Record<What, Record<Phase, { doing: (n: string) => string; done: string; said: (n: string) => string }>> = {
  pdf: {
    rendering: { doing: (n) => `Burning boxes into page ${n}`, done: 'Boxes burned into every page', said: (n) => `Redacting page ${n}…` },
    building: { doing: () => 'Building the new PDF', done: 'New PDF built', said: () => 'Building the new PDF…' },
    verifying: { doing: () => 'Checking the new file', done: 'Checked', said: () => 'Checking the new file…' },
  },
  photo: {
    rendering: { doing: () => 'Burning boxes into the photo', done: 'Boxes burned in', said: () => 'Redacting the photo…' },
    building: { doing: () => 'Saving the new photo', done: 'New photo saved', said: () => 'Saving the new photo…' },
    verifying: { doing: () => 'Checking the new file', done: 'Checked', said: () => 'Checking the new file…' },
  },
  photos: {
    rendering: { doing: (n) => `Placing photo ${n}`, done: 'Every photo redacted and placed', said: (n) => `Placing photo ${n}…` },
    building: { doing: () => 'Building the new PDF', done: 'New PDF built', said: () => 'Building the new PDF…' },
    verifying: { doing: () => 'Checking the new file', done: 'Checked', said: () => 'Checking the new file…' },
  },
};
const ORDER: Phase[] = ['rendering', 'building', 'verifying'];

/** The three real stages of an export, ticked off as they finish, and a bar that only moves when a page is done. */
export function ExportSteps({ progress, what, onCancel }: { progress: ExportProgress; what: What; onCancel: () => void }) {
  const fraction = (progress.phase === 'rendering' ? progress.done : progress.total) / Math.max(1, progress.total);
  const count = `${Math.min(progress.done + 1, progress.total)} of ${progress.total}`;
  const at = ORDER.indexOf(progress.phase);
  return (
    <div className="mt-4" role="status" aria-live="polite">
      <p data-testid="export-progress" className="sr-only">
        {WORDS[what][progress.phase].said(count)}
      </p>
      <ol aria-hidden className="space-y-2.5">
        {ORDER.map((phase, i) => {
          const state = i < at ? 'done' : i === at ? 'doing' : 'todo';
          const words = WORDS[what][phase];
          return (
            <li key={phase} className={`flex items-center gap-3 ${state === 'todo' ? 'text-ink-2/70' : ''}`}>
              <span
                className={[
                  'flex size-6 shrink-0 items-center justify-center rounded-full border-2 text-[13px] font-bold',
                  state === 'done' ? 'stamp-in border-teal bg-teal text-white [--stamp-rot:0deg]' : state === 'doing' ? 'border-ink' : 'border-rule',
                ].join(' ')}
              >
                {state === 'done' ? '✓' : state === 'doing' ? <span className="size-2 rounded-full bg-ink" /> : ''}
              </span>
              <span className={state === 'doing' ? 'font-semibold' : ''}>{state === 'done' ? words.done : `${words.doing(count)}…`}</span>
            </li>
          );
        })}
      </ol>
      {/* The progress bar is a redaction bar being drawn. */}
      <div className="mt-4 h-3 bg-shade">
        <div className="h-full bg-redact transition-[width] motion-reduce:transition-none duration-150" style={{ width: `${fraction * 100}%` }} />
      </div>
      <div className="mt-6 flex justify-end">
        <button type="button" onClick={onCancel} className={btn.secondary}>
          Cancel
        </button>
      </div>
    </div>
  );
}
