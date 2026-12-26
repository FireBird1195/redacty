import { memo, useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Batch } from '../../batch/Batch';
import type { BatchFile, BatchState } from '../../batch/types';
import { shownPages } from '../../batch/same';
import { toDisplayedRect } from '../../geometry/coords';
import type { NormalizedRect } from '../../types/redaction';
import { Icon } from '../Icon';
import { btn } from '../kit';
import { sweepDelay, sweepStep } from './sweep';
import { statusOf } from './fileStatus';

interface Props {
  batch: Batch;
  state: BatchState;
  onGo: (id: string) => void;
  /** Where the current file's own pages are drawn (by the editor). */
  slotRef: (el: HTMLElement | null) => void;
  onRedactAll: () => void;
  onUndoAll: () => void;
  /** With two or more photos: put them in one PDF. */
  onCombine?: () => void;
  /** Phones: side by side, along the bottom. */
  row?: boolean;
}

/**
 * Every file as a small page, like a print preview. Boxes show on them as
 * they are added, so "Redact all" can be seen going from file to file.
 */
export function FilePreviews({ batch, state, onGo, slotRef, onRedactAll, onUndoAll, onCombine, row = false }: Props) {
  const list = useRef<HTMLDivElement>(null);
  const { files, currentId, sweep } = state;
  const here = batch.current;
  // Something has to be hidden, or suggested, before there is anything to repeat.
  const canRedact = !here.problem && (here.redactions.present.boxes.length > 0 || batch.pending(here).length > 0 || state.learned.length > 0 || !!state.picked);

  // Keep the current file in view.
  useEffect(() => {
    list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [currentId]);

  // Follow the black bars from file to file, then come back.
  const sweptAt = sweep?.at;
  useEffect(() => {
    if (!sweptAt || Date.now() - sweptAt > 400 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const el = list.current;
    if (!el) return;
    const order = [...el.querySelectorAll<HTMLElement>('[data-sweep]')].sort((a, b) => Number(a.dataset.sweep) - Number(b.dataset.sweep));
    const timers = order.map((item, i) =>
      window.setTimeout(() => item.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' }), (i + 1) * sweepStep(order.length)),
    );
    timers.push(
      window.setTimeout(
        () => el.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' }),
        order.length * sweepStep(order.length) + 900,
      ),
    );
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [sweptAt]);

  const combine = onCombine && (
    <button type="button" onClick={onCombine} className={`${btn.secondary} ${btn.small} h-8 flex-1`} data-testid="combine-photos">
      <Icon name="pages" className="size-4" />
      Photos in one PDF
    </button>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className={`flex shrink-0 items-center gap-2 border-manila-edge bg-manila px-3 ${row ? 'h-12 border-t' : 'h-12 border-b'}`}>
        <button type="button" onClick={onRedactAll} disabled={!canRedact} title={canRedact ? undefined : 'Hide something in this file first'} className={`${btn.primary} ${btn.small} h-8 flex-1`} data-testid="redact-all-files">
          Redact all files
        </button>
        {sweep && (
          <button type="button" onClick={onUndoAll} aria-label="Undo for all files" data-tip="Undo for all files" data-tip-align="end" className={`${btn.icon} size-8`}>
            <Icon name="undo" className="size-[18px]" />
          </button>
        )}
        {row && combine}
      </div>
      <div ref={list} className={row ? 'overflow-x-auto px-3 py-3' : 'min-h-0 flex-1 overflow-y-auto px-3 py-4'}>
        <ol className={row ? 'flex w-max items-start gap-3' : 'flex flex-col gap-4'}>
          {files.map((f) => (
            <Preview
              key={f.id}
              batch={batch}
              f={f}
              current={f.id === currentId}
              sweepAt={sweep?.at ?? 0}
              onGo={onGo}
              slotRef={!row && f.id === currentId ? slotRef : undefined}
              row={row}
            />
          ))}
        </ol>
      </div>
      {!row && combine && <div className="flex h-12 shrink-0 items-center border-t border-manila-edge bg-manila px-3">{combine}</div>}
    </div>
  );
}

const TONE = {
  plain: 'text-ink-2',
  busy: 'text-ink-2',
  look: 'bg-sticky text-case-ink px-1.5 font-semibold',
  stop: 'text-error font-semibold',
  good: 'text-pass font-semibold',
};

interface PreviewProps {
  batch: Batch;
  f: BatchFile;
  current: boolean;
  sweepAt: number;
  onGo: (id: string) => void;
  slotRef?: (el: HTMLElement | null) => void;
  row: boolean;
}

const Preview = memo(function Preview({ batch, f, current, sweepAt, onGo, slotRef, row }: PreviewProps) {
  const status = statusOf(batch, f);
  // The current file opens out: its pages take the place of the picture.
  const opened = current && !row && !f.problem && (f.info?.pageCount ?? 1) > 1;
  const pages = f.info?.pageCount;
  return (
    <li data-sweep={f.sweep || undefined} data-testid="file-preview" data-status={status.text} className={row ? 'w-[92px]' : ''}>
      <button
        type="button"
        onClick={() => onGo(f.id)}
        aria-current={current ? 'true' : undefined}
        className={['group block w-full rounded-[var(--radius-ctl)] p-2 text-left', current ? 'bg-shade ring-2 ring-ink' : 'hover:bg-shade'].join(' ')}
      >
        {!opened && (
          <span aria-hidden className={`relative mx-auto block ${row ? 'w-[72px]' : 'w-[118px]'}`}>
            <PagePicture batch={batch} f={f} sweepAt={sweepAt} reading={status.tone === 'busy'} />
          </span>
        )}
        <span className={`${opened ? '' : 'mt-2'} flex items-baseline gap-1.5 text-[13px]`}>
          <span className="font-mono text-[12px] text-ink-2 tabular-nums">
            <span className="sr-only">File </span>
            {f.number}
          </span>
          <span className={`min-w-0 flex-1 truncate ${current ? 'font-semibold' : ''}`} title={f.name}>
            {f.name}
          </span>
        </span>
        <span className="mt-0.5 flex items-center justify-between gap-1 text-[12px]">
          <span className={`inline-flex items-center gap-1 rounded-[3px] ${TONE[status.tone]}`}>
            {status.icon && <Icon name={status.icon} className="size-3.5" />}
            {status.text}
          </span>
          {!row && pages !== undefined && pages > 1 && <span className="text-ink-2">{pages} pages</span>}
        </span>
      </button>
      {opened && <div ref={slotRef} data-testid="file-pages" className="mt-1 border-l-2 border-ink pl-1" />}
    </li>
  );
});

/** Page 1 with its boxes: black for redacted, yellow for suggested. */
export function PagePicture({ batch, f, sweepAt = 0, reading = false }: { batch: Batch; f: BatchFile; sweepAt?: number; reading?: boolean }) {
  const page = f.info ? shownPages(f)[0] : undefined;
  const place = (r: NormalizedRect): CSSProperties => {
    const d = toDisplayedRect(r, page?.rotation ?? 0);
    return { left: `${d.x * 100}%`, top: `${d.y * 100}%`, width: `${d.width * 100}%`, height: `${d.height * 100}%` };
  };
  return (
    <span
      className="relative block overflow-hidden bg-white shadow-[0_1px_2px_rgb(0_0_0/0.25),0_4px_10px_rgb(0_0_0/0.15)]"
      style={{ aspectRatio: f.preview?.aspect ?? 0.707 }}
    >
      {f.preview ? <img src={f.preview.url} alt="" draggable={false} className="absolute inset-0 size-full" /> : <BlankPage />}
      {page &&
        batch
          .pending(f)
          .filter((c) => c.page === 0 && c.category !== 'image')
          .flatMap((c) => c.rects.map((r, i) => <span key={`${c.id}-${i}`} className="absolute bg-hl/60" style={place(r)} />))}
      {page &&
        f.redactions.present.boxes
          .filter((b) => b.page === 0)
          .map((b) => (
            <Bar key={b.id} style={place(b.rect)} delay={sweepDelay(f, sweepAt)} />
          ))}
      {reading && <span className="scan-line absolute inset-x-0 top-1/2 h-0.5 bg-stamp/80" />}
      {f.problem && (
        <span className="absolute inset-0 grid place-items-center bg-paper/80 text-ink">
          <Icon name={f.problem.startsWith('password') ? 'lock' : 'cross'} className="size-7" />
        </span>
      )}
      {f.saved && (
        <span className="absolute inset-0 grid place-items-center">
          <span className="stamp stamp-in bg-cream/70 text-[11px] !text-teal">Passed</span>
        </span>
      )}
    </span>
  );
}

/** Yellow until its turn comes, then black. The wait is set when it first appears. */
function Bar({ style, delay }: { style: CSSProperties; delay: number }) {
  const [wait] = useState(delay);
  return (
    <span className={`absolute ${wait ? 'bg-hl/60' : ''}`} style={style}>
      <span className="ink-wipe block size-full bg-redact" style={wait ? { animationDelay: `${wait}ms` } : undefined} />
    </span>
  );
}

/** A page nobody has read yet: grey lines, no words. */
export function BlankPage({ big = false }: { big?: boolean }) {
  const lines = [45, 0, 88, 76, 92, 60, 0, 84, 90, 70, 0, 66, 88, 40];
  return (
    <span aria-hidden className={`absolute inset-0 flex flex-col bg-white ${big ? 'gap-[2.2%] p-[9%]' : 'gap-[4%] p-[12%]'}`}>
      {lines.slice(0, big ? 14 : 9).map((w, i) => (
        <span key={i} className={`block ${i === 0 ? 'bg-ink/50' : 'bg-ink/20'} ${big ? 'h-[1.6%]' : 'h-[3%]'}`} style={{ width: `${w}%` }} />
      ))}
    </span>
  );
}
