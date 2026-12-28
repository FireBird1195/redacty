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
  /** Where the current file's own pages are drawn (by the editor): the first over its name, the rest under it. */
  slots?: Slots;
  /** Phones: one line each, with the whole name, and the button for all of them underneath. */
  row?: { onRedactAll: () => void; onUndoAll: () => void };
}

interface Slots {
  cover: (el: HTMLElement | null) => void;
  pages: (el: HTMLElement | null) => void;
}

interface RedactAllProps {
  batch: Batch;
  state: BatchState;
  onRedactAll: () => void;
  onUndoAll: () => void;
  big?: boolean;
}

/** Something has to be suggested or hidden, here or in another file, before there is anything to do. */
const canRedactAll = (batch: Batch, state: BatchState) => {
  const here = batch.current;
  return !here.problem && (here.redactions.present.boxes.length > 0 || batch.pending(here).length > 0 || state.learned.length > 0 || !!state.picked || state.files.some((f) => !f.problem && batch.pending(f).length > 0));
};

function RedactAllFiles({ batch, state, onRedactAll, onUndoAll, big = false }: RedactAllProps) {
  const can = canRedactAll(batch, state);
  return (
    <>
      <button type="button" onClick={onRedactAll} disabled={!can} title={can ? undefined : 'Nothing to redact yet'} className={`${btn.primary} ${big ? 'h-12 text-[15px]' : `${btn.small} h-8`} flex-1`} data-testid="redact-all-files">
        Redact all files
      </button>
      {state.sweep && (
        <button type="button" onClick={onUndoAll} aria-label="Undo for all files" data-tip="Undo for all files" data-tip-align="end" className={`${btn.icon} ${big ? 'size-12' : 'size-8'}`}>
          <Icon name="undo" className="size-[18px]" />
        </button>
      )}
    </>
  );
}

/** Larger screens: what can be done with the whole set, level with the editor's tools. "Add files" is in the same corner for one file and for many. */
export function FilesTools({ onAdd, folded, ...all }: RedactAllProps & { onAdd: () => void; /** The panel is folded: only the button to add files fits. */ folded: boolean }) {
  const several = all.state.files.length > 1;
  return (
    <div className={`flex h-12 shrink-0 items-center gap-2 border-b border-manila-edge bg-manila ${folded ? 'justify-center' : 'px-3'}`}>
      {!folded && several && <RedactAllFiles {...all} />}
      {!folded && !several ? (
        <button type="button" onClick={onAdd} className={`${btn.quiet} h-8 flex-1 pr-[9px] text-[13px]`} data-testid="add-files">
          Add files
          <Icon name="plus" className="ml-auto size-[18px]" />
        </button>
      ) : (
        <button type="button" onClick={onAdd} aria-label="Add files" data-tip="Add files" data-tip-align={folded ? 'start' : 'end'} className={`${btn.icon} size-8`} data-testid="add-files">
          <Icon name="plus" className="size-[18px]" />
        </button>
      )}
    </div>
  );
}

/**
 * Every file as a small page, like a print preview. Boxes show on them as
 * they are added, so "Redact all" can be seen going from file to file.
 */
export function FilePreviews({ batch, state, onGo, slots, row }: Props) {
  const list = useRef<HTMLDivElement>(null);
  const { files, currentId, doc, sweep } = state;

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

  const items = files.map((f) => (
    <Preview key={f.id} batch={batch} f={f} current={f.id === currentId} sweepAt={sweep?.at ?? 0} onGo={onGo} slots={!row && doc && f.id === currentId ? slots : undefined} row={!!row} />
  ));
  if (row)
    return (
      <>
        <div ref={list} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <ol>{items}</ol>
        </div>
        <div className="flex shrink-0 items-center gap-2 border-t border-rule px-4 py-3 short:py-1.5">
          {canRedactAll(batch, state) || sweep ? <RedactAllFiles batch={batch} state={state} {...row} big /> : <p className="flex min-h-12 items-center text-[14px] text-ink-2">Nothing to redact yet. When something is, you can do it in all of them from here.</p>}
        </div>
      </>
    );
  return (
    <div ref={list} className="min-h-0 flex-1 scroll-py-2 overflow-y-auto px-3 pt-1 pb-4">
      <ol className="flex flex-col gap-4">{items}</ol>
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
  /** Only for the file that is open. */
  slots?: Slots;
  row: boolean;
}

const Preview = memo(function Preview({ batch, f, current, sweepAt, onGo, slots, row }: PreviewProps) {
  const status = statusOf(batch, f);
  // The current file opens out: its picture becomes the button to page 1, and the other pages are listed under it.
  const opened = slots && (f.info?.pageCount ?? 1) > 1 ? slots : undefined;
  const pages = f.info?.pageCount;
  // As on the desk, a long page is narrower rather than taller, so the name under it stays in view.
  const width = Math.min(118, Math.max(48, 168 * (f.preview?.aspect ?? 0.707)));
  if (row)
    return (
      <li data-sweep={f.sweep || undefined} data-testid="file-preview" data-status={status.text}>
        <button
          type="button"
          onClick={() => onGo(f.id)}
          aria-current={current ? 'true' : undefined}
          className={['flex min-h-17 w-full items-center gap-3.5 px-4 py-2 text-left active:bg-shade', current ? 'bg-shade shadow-[inset_4px_0_var(--color-ink)]' : ''].join(' ')}
        >
          <span aria-hidden className="relative block w-10 shrink-0">
            <PagePicture batch={batch} f={f} sweepAt={sweepAt} reading={status.tone === 'busy'} tiny />
          </span>
          <span className="min-w-0 flex-1">
            <span className={`line-clamp-2 text-[15px] leading-snug break-words ${current ? 'font-bold' : 'font-medium'}`}>
              <span className="sr-only">File {f.number}: </span>
              {f.name}
            </span>
            <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[13px]">
              <span className={`inline-flex items-center gap-1 rounded-[3px] ${TONE[status.tone]}`}>
                {status.icon && <Icon name={status.icon} className="size-3.5" />}
                {status.text}
              </span>
              {pages !== undefined && <span className="text-ink-2">{pages === 1 ? '1 page' : `${pages} pages`}</span>}
            </span>
          </span>
          {current && <Icon name="check" className="size-5 shrink-0" />}
        </button>
      </li>
    );
  return (
    <li data-sweep={f.sweep || undefined} data-testid="file-preview" data-status={status.text}>
      {/* The name comes under the picture, whatever the file. Its button covers the whole card, but for a picture that is a button itself. */}
      <div className={['relative rounded-[var(--radius-ctl)] p-2', current ? 'bg-shade ring-2 ring-ink' : 'hover:bg-shade'].join(' ')}>
        {opened ? (
          <div ref={opened.cover} data-testid="file-cover" className="relative z-1 mx-auto" style={{ width }} />
        ) : (
          <span aria-hidden className="relative mx-auto block" style={{ width }}>
            <PagePicture batch={batch} f={f} sweepAt={sweepAt} reading={status.tone === 'busy'} />
          </span>
        )}
        <button
          type="button"
          onClick={() => onGo(f.id)}
          aria-current={current ? 'true' : undefined}
          title={f.name}
          className="mt-2 block w-full text-left outline-none after:absolute after:inset-0 after:rounded-[var(--radius-ctl)] focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-link"
        >
          <span className="flex items-baseline gap-1.5 text-[13px]">
            <span className="font-mono text-[12px] text-ink-2 tabular-nums">
              <span className="sr-only">File </span>
              {f.number}
            </span>
            <span className={`min-w-0 flex-1 truncate ${current ? 'font-semibold' : ''}`}>{f.name}</span>
          </span>
          <span className="mt-0.5 flex items-center justify-between gap-1 text-[12px]">
            <span className={`inline-flex items-center gap-1 rounded-[3px] ${TONE[status.tone]}`}>
              {status.icon && <Icon name={status.icon} className="size-3.5" />}
              {status.text}
            </span>
            {pages !== undefined && pages > 1 && <span className="text-ink-2">{pages} pages</span>}
          </span>
        </button>
      </div>
      {opened && <div ref={opened.pages} data-testid="file-pages" className="mt-1 border-l-2 border-ink pl-1" />}
    </li>
  );
});

/** Page 1 with its boxes: black for redacted, yellow for suggested. */
export function PagePicture({ batch, f, sweepAt = 0, reading = false, tiny = false }: { batch: Batch; f: BatchFile; sweepAt?: number; reading?: boolean; /** Too small for a stamp. */ tiny?: boolean }) {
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
          <Icon name={f.problem.startsWith('password') ? 'lock' : 'cross'} className={tiny ? 'size-5' : 'size-7'} />
        </span>
      )}
      {f.saved && !tiny && (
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
