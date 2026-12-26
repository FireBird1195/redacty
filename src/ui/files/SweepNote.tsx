import { isLocked, needsLook, type Batch } from '../../batch/Batch';
import type { BatchState } from '../../batch/types';
import { Icon } from '../Icon';
import { btn } from '../kit';

/** What "Redact all files" did, what it left for the person, and the way back. */
export function SweepNote({ batch, state, giveWay, onUndo, onClose }: { batch: Batch; state: BatchState; giveWay: boolean; onUndo: () => void; onClose: () => void }) {
  const { files, sweep } = state;
  if (!sweep) return null;
  const n = Object.values(sweep.boxIds).filter((ids) => ids.length > 0).length;
  const look = files.filter((f) => needsLook(batch, f)).length;
  const different = files.filter((f) => f.bulk === 'different').length;
  const locked = files.filter((f) => f.bulk === 'waiting' && isLocked(f)).length;
  const waiting = files.filter((f) => f.bulk === 'waiting' && !isLocked(f)).length;
  const be = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  const parts = [
    waiting ? `${be(waiting, 'is', 'are')} next, once ${waiting === 1 ? "it's" : "they're"} read.` : '',
    locked ? `${be(locked, 'is', 'are')} locked, and will follow once you open ${locked === 1 ? 'it' : 'them'}.` : '',
    look ? `${be(look, 'needs', 'need')} a look.` : '',
    different ? `${be(different, "looks different, so we left it", "look different, so we left them")} alone.` : '',
  ].filter(Boolean);
  return (
    <div className={`pointer-events-none absolute inset-x-3 bottom-4 z-10 flex justify-center ${giveWay ? 'max-ed:hidden' : ''}`}>
      <div data-testid="sweep-note" className="sheet-in pointer-events-auto flex max-w-lg flex-wrap items-center gap-x-3 gap-y-2 border-l-4 border-gold bg-paper py-2.5 pr-2 pl-4 text-[14px] text-ink shadow-[0_12px_36px_rgb(0_0_0/0.5)]">
        <p role="status" className={parts.length ? 'min-w-0 flex-1 basis-44' : 'whitespace-nowrap'}>
          <span className="font-semibold">
            {n} {n === 1 ? 'file' : 'files'} redacted.
          </span>{' '}
          {parts.join(' ')}
        </p>
        <button type="button" onClick={onUndo} className={`${btn.secondary} ${btn.small} h-8`}>
          <Icon name="undo" className="size-4" />
          Undo for all files
        </button>
        <button type="button" onClick={onClose} aria-label="Dismiss" className={`${btn.icon} size-8`}>
          <Icon name="close" className="size-4" />
        </button>
      </div>
    </div>
  );
}
