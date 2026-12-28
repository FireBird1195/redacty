import { isLocked, needsLook, type Batch } from '../../batch/Batch';
import type { BatchState } from '../../batch/types';
import { Icon } from '../Icon';
import { btn } from '../kit';

/** What "Redact all files" did, what it left for the person, and the way back. */
export function SweepNote({ batch, state, giveWay, onUndo, onOnlyChosen, onClose }: { batch: Batch; state: BatchState; giveWay: boolean; onUndo: () => void; onOnlyChosen: () => void; onClose: () => void }) {
  const { files, sweep } = state;
  if (!sweep) return null;
  const n = Object.values(sweep.boxIds).filter((ids) => ids.length > 0).length;
  const look = files.filter((f) => needsLook(batch, f)).length;
  const different = files.filter((f) => f.bulk === 'different').length;
  const locked = files.filter((f) => f.bulk === 'waiting' && isLocked(f)).length;
  const waiting = files.filter((f) => f.bulk === 'waiting' && !isLocked(f)).length;
  // Read, and nothing private turned up: say so, rather than let it pass for redacted.
  const empty = files.filter((f) => f.bulk === 'done' && f.redactions.present.boxes.length === 0 && !needsLook(batch, f)).length;
  const { chosen } = sweep;
  const be = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  // Short enough for one line on most phones.
  const parts = [
    waiting ? `${waiting} still being read` : '',
    locked ? `${locked} locked` : '',
    look ? `${be(look, 'needs', 'need')} a look` : '',
    different ? `${be(different, 'looks', 'look')} different, skipped` : '',
    empty ? `nothing found in ${empty}` : '',
  ].filter(Boolean);
  return (
    <div className={`pointer-events-none absolute inset-x-3 bottom-4 z-10 flex justify-center max-ed:bottom-3 ${giveWay ? 'max-ed:hidden' : ''}`}>
      {/* Dark, so it stands off the white page. One bright button: the way back. */}
      <div data-testid="sweep-note" className="ed-dark sheet-in pointer-events-auto flex max-w-lg items-center gap-3 rounded-[10px] bg-night py-2 pr-1 pl-3 text-chalk shadow-[0_0_0_1px_var(--color-case-ink-2),0_14px_36px_rgb(0_0_0/0.5)] max-ed:w-full">
        <span aria-hidden className="pop flex size-8 shrink-0 max-[359px]:hidden items-center justify-center rounded-full bg-gold text-case-ink">
          <Icon name="check" className="size-5" />
        </span>
        <p role="status" className="min-w-0 flex-1 pr-1 leading-tight">
          <span className="block text-[16px] font-bold whitespace-nowrap text-white">
            {n} {n === 1 ? 'file' : 'files'} redacted
          </span>
          {parts.length > 0 && <span className="mt-0.5 block text-[13px] text-chalk-dim">{parts.join(' · ')}</span>}
          {/* They had hidden a few things and left the rest, which may have been on purpose. */}
          {chosen && (
            <button type="button" onClick={onOnlyChosen} className="mt-1 block text-[13px] text-chalk underline underline-offset-2 hover:no-underline max-ed:py-1.5">
              {chosen.layout ? 'Only hide what my layout covers' : `Only hide the ${chosen.spots === 1 ? '1 spot' : `${chosen.spots} spots`} I chose`}
            </button>
          )}
        </p>
        <div className="flex shrink-0 items-center">
          <button type="button" onClick={onUndo} aria-label="Undo all" data-tip="Undo for all files" className={`${btn.gold} h-10! gap-1.5 px-3!`}>
            <Icon name="undo" className="size-[18px]" />
            Undo
          </button>
          <button type="button" onClick={onClose} aria-label="Dismiss" className="flex size-10 items-center justify-center rounded-[var(--radius-ctl)] text-chalk-dim hover:bg-white/10 hover:text-chalk max-ed:size-11">
            <Icon name="close" className="size-[18px]" />
          </button>
        </div>
      </div>
    </div>
  );
}
