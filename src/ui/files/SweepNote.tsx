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
  // Short enough for one line on most phones.
  const parts = [
    waiting ? `${waiting} still being read` : '',
    locked ? `${locked} locked` : '',
    look ? `${be(look, 'needs', 'need')} a look` : '',
    different ? `${be(different, 'looks', 'look')} different, left alone` : '',
  ].filter(Boolean);
  return (
    <div className={`pointer-events-none absolute inset-x-3 bottom-4 z-10 flex justify-center max-ed:bottom-3 ${giveWay ? 'max-ed:hidden' : ''}`}>
      <div data-testid="sweep-note" className="sheet-in pointer-events-auto flex max-w-lg items-center border-l-4 border-gold bg-paper py-1.5 pr-1.5 pl-4 text-ink shadow-[0_12px_36px_rgb(0_0_0/0.5)] max-ed:w-full max-ed:py-1 max-ed:pr-0.5 max-ed:pl-3">
        <p role="status" className="min-w-0 flex-1 pr-3 leading-tight">
          <span className="block text-[15px] font-semibold">
            {n} {n === 1 ? 'file' : 'files'} redacted
          </span>
          {parts.length > 0 && <span className="mt-0.5 block text-[13px] text-ink-2">{parts.join(' · ')}</span>}
        </p>
        <button type="button" onClick={onUndo} className={`${btn.quiet} shrink-0 whitespace-nowrap max-ed:h-11`}>
          <Icon name="undo" className="size-4" />
          Undo all
        </button>
        <button type="button" onClick={onClose} aria-label="Dismiss" className={`${btn.icon} shrink-0 max-ed:size-11`}>
          <Icon name="close" className="size-4" />
        </button>
      </div>
    </div>
  );
}
