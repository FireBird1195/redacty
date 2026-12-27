/**
 * Phones: every open file, always in view just above the tools, one tap away.
 * Seeing the files beats a count behind a button: nothing to remember, nothing
 * to discover. With more than fit, the last one is cut off at the edge, which
 * says there are more; the button on the left lists them all.
 */
import { memo, useEffect, useRef } from 'react';
import type { Batch } from '../../batch/Batch';
import type { BatchFile, BatchState } from '../../batch/types';
import { Icon } from '../Icon';
import { calm } from '../calm';
import { PagePicture } from './FilePreviews';
import { statusOf } from './fileStatus';
import { splitName } from './splitName';

interface Props {
  batch: Batch;
  state: BatchState;
  onGo: (id: string) => void;
  listOpen: boolean;
  onList: () => void;
}

export function FileStrip({ batch, state, onGo, listOpen, onList }: Props) {
  const { files, currentId, sweep } = state;
  const row = useRef<HTMLOListElement>(null);
  const settled = useRef(false);

  // The open file sits in the middle, so its neighbours show on both sides.
  useEffect(() => {
    const el = row.current;
    const here = el?.querySelector<HTMLElement>('[aria-current]');
    if (!el || !here) return;
    const left = here.offsetLeft - (el.clientWidth - here.offsetWidth) / 2;
    el.scrollTo({ left, behavior: settled.current && !calm() ? 'smooth' : 'auto' });
    settled.current = true;
  }, [currentId, files.length]);

  return (
    <nav
      aria-label="Files"
      data-testid="file-strip"
      className="ed-dark flex h-15 shrink-0 items-stretch border-t border-black/40 bg-night max-ed:order-2 short:h-12 ed:hidden group-has-[[data-review]]/desk:hidden group-has-[[data-over-page]]/desk:relative group-has-[[data-over-page]]/desk:z-21"
    >
      <button
        type="button"
        onClick={onList}
        aria-haspopup="dialog"
        aria-expanded={listOpen}
        data-testid="all-files"
        className="press flex w-14 shrink-0 flex-col items-center justify-center gap-1 border-r border-rule text-ink"
      >
        <Icon name="grid" className="size-5" />
        <span className="text-[11px] leading-none whitespace-nowrap tabular-nums">
          <span className="sr-only">See all </span>
          {files.length} files
        </span>
      </button>
      <ol ref={row} className="no-bar relative flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto overscroll-x-contain px-2">
        {files.map((f) => (
          <Tab key={f.id} batch={batch} f={f} of={files.length} current={f.id === currentId} sweepAt={sweep?.at ?? 0} onGo={onGo} />
        ))}
      </ol>
    </nav>
  );
}

const Tab = memo(function Tab({ batch, f, of, current, sweepAt, onGo }: { batch: Batch; f: BatchFile; of: number; current: boolean; sweepAt: number; onGo: (id: string) => void }) {
  const status = statusOf(batch, f);
  const [start, end] = splitName(f.name);
  return (
    <li className="shrink-0">
      <button
        type="button"
        onClick={() => onGo(f.id)}
        aria-current={current ? 'true' : undefined}
        // What is on the button first, for voice control; then the whole name.
        aria-label={`${start}${end} ${status.text}. File ${f.number} of ${of}, ${f.name}`}
        data-testid="file-tab"
        className={[
          'press flex h-12 w-36 items-center gap-2 rounded-md pr-2 pl-1.5 text-left short:h-11',
          current ? 'bg-cream text-case-ink' : 'bg-white/8 text-chalk',
        ].join(' ')}
      >
        <span aria-hidden className="flex h-9 w-[26px] shrink-0 items-center overflow-hidden">
          <span className="block w-full">
            <PagePicture batch={batch} f={f} sweepAt={sweepAt} tiny />
          </span>
        </span>
        <span className="min-w-0 flex-1">
          <span className={`flex text-[13px] leading-tight whitespace-nowrap ${current ? 'font-bold' : 'font-medium'}`}>
            <span className="truncate">{start}</span>
            {end && <span className="shrink-0">{end}</span>}
          </span>{' '}
          <span className={`mt-0.5 flex items-center gap-1 text-[12px] leading-tight ${current ? 'text-case-ink-2' : 'text-chalk-dim'}`}>
            {status.icon && <Icon name={status.icon} className="size-3.5 shrink-0" />}
            <span className="truncate">{status.text}</span>
          </span>
        </span>
      </button>
    </li>
  );
});

/** After the last page: carry on to the next file, the way the pages carried on. */
export function NextFile({ batch, f, of, onGo }: { batch: Batch; f: BatchFile; of: number; onGo: (id: string) => void }) {
  return (
    <button
      type="button"
      onClick={() => onGo(f.id)}
      data-testid="next-file"
      className="press flex min-h-20 w-full items-center gap-3 overflow-hidden rounded-md border border-chalk/25 bg-night pr-3 pl-4 text-left text-chalk ed:hidden"
    >
      <span aria-hidden className="mt-3 block h-17 w-14 shrink-0 self-end overflow-hidden">
        <PagePicture batch={batch} f={f} tiny />
      </span>
      <span className="min-w-0 flex-1 py-3">
        <span className="block text-[13px] text-chalk-dim">
          Next file, {f.number} of {of}
        </span>
        <span className="line-clamp-2 text-[15px] leading-snug font-semibold break-words">{f.name}</span>
      </span>
      <Icon name="chevronRight" className="size-6 shrink-0" />
    </button>
  );
}
