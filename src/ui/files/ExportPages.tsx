/**
 * The left side of the Export screen. For one PDF, its pages, laid out by the
 * same sums as the finished file, so what you see is what you get. For
 * separate files, a tile for each, to tick or untick.
 */
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import type { Batch } from '../../batch/Batch';
import { boxesOn, keptPages, shapeOf, type PageRef } from '../../batch/makeFile';
import { shownPages } from '../../batch/same';
import type { BatchFile } from '../../batch/types';
import { intoPages, type PerPage, type Place, type Sheet, type Size } from '../../export/pageSetup';
import { toDisplayedRect } from '../../geometry/coords';
import { Icon } from '../Icon';
import { BlankPage } from './FilePreviews';
import { keyOf } from './usePagePictures';

const percent = (part: Place, whole: Size): CSSProperties => ({
  left: `${(part.x / whole.width) * 100}%`,
  top: `${(part.y / whole.height) * 100}%`,
  width: `${(part.width / whole.width) * 100}%`,
  height: `${(part.height / whole.height) * 100}%`,
});

/** A page as big as fits its tile, whatever its shape. The tile's own size comes from the list around it. */
const inTile = ({ width, height }: Size): CSSProperties => ({ aspectRatio: width / height, height: `min(var(--tile-h), calc(var(--tile-w) / ${width / height}))` });

const LIST = [
  'flex min-h-0 gap-x-5 gap-y-6 p-5 md:flex-1 md:flex-wrap md:content-start md:justify-center md:overflow-y-auto md:p-7',
  'max-md:overflow-x-auto max-md:[--tile-h:190px] max-md:[--tile-w:170px]',
].join(' ');
const GREY = '[&_img]:grayscale';
const ROOMY = 'md:[--tile-h:380px] md:[--tile-w:300px]';
const USUAL = 'md:[--tile-h:212px] md:[--tile-w:168px]';
const TILE = 'flex shrink-0 flex-col justify-end max-md:first:ml-auto max-md:last:mr-auto';
const CAPTION = 'mt-2 text-center text-[13px] text-chalk-dim tabular-nums';

interface Pictures {
  need: (p: PageRef) => void;
  pictureOf: (p: PageRef) => string | undefined;
}

interface PagesProps extends Pictures {
  batch: Batch;
  pages: PageRef[];
  sheets: Sheet[];
  perPage: PerPage;
  grey: boolean;
  chosen: string | null;
  onChoose: (key: string | null) => void;
  /** Drop one page before another, or at the end. */
  onMove: (from: string, before: string | null) => void;
  children?: ReactNode;
}

/** The pages of one PDF. Drag to move them; or pick one, and use the buttons underneath. */
export function PdfPages({ batch, pages, sheets, perPage, grey, chosen, onChoose, onMove, need, pictureOf, children }: PagesProps) {
  const [drag, setDrag] = useState<{ key: string; over: string | null; after: boolean } | null>(null);
  const from = useRef<{ key: string; x: number; y: number } | null>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const dropped = useRef(false);
  const keys = pages.map(keyOf);

  // Mouse and pen only: on touch screens a drag scrolls, and the buttons move pages.
  function down(e: PointerEvent, key: string) {
    dropped.current = false;
    if (e.pointerType === 'touch' || e.button !== 0 || pages.length < 2) return;
    from.current = { key, x: e.clientX, y: e.clientY };
  }
  useEffect(() => {
    const move = (e: globalThis.PointerEvent) => {
      const f = from.current;
      if (!f) return;
      if (!drag && Math.hypot(e.clientX - f.x, e.clientY - f.y) < 6) return;
      if (ghost.current) ghost.current.style.transform = `translate(${e.clientX + 10}px, ${e.clientY + 10}px)`;
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-page-key]');
      const box = el?.getBoundingClientRect();
      const over = el?.dataset.pageKey ?? drag?.over ?? null;
      const after = box ? e.clientX > box.left + box.width / 2 : (drag?.after ?? false);
      if (!drag || drag.over !== over || drag.after !== after) setDrag({ key: f.key, over, after });
    };
    const up = () => {
      from.current = null;
      if (!drag) return;
      dropped.current = true;
      setDrag(null);
      if (!drag.over || drag.over === drag.key) return;
      const before = drag.after ? (keys[keys.indexOf(drag.over) + 1] ?? null) : drag.over;
      if (before !== drag.key) onMove(drag.key, before);
    };
    const cancel = () => {
      from.current = null;
      setDrag(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
    };
  });
  const lifted = drag && pages.find((p) => keyOf(p) === drag.key);

  return (
    <>
      <ol aria-label="Pages of the PDF" data-testid="export-pages" className={`${LIST} ${sheets.length <= 2 ? ROOMY : USUAL} ${drag ? 'cursor-grabbing select-none' : ''} ${grey ? GREY : ''}`}>
        {intoPages(pages, perPage).map((group, i) => (
          <li key={i} className={TILE} data-testid="export-page">
            <div className="relative bg-white shadow-[0_1px_2px_rgb(0_0_0/0.3),0_8px_20px_rgb(0_0_0/0.35)] motion-safe:transition-[height] motion-safe:duration-200" style={inTile(sheets[i])}>
              {group.map((p, n) => {
                const key = keyOf(p);
                const at = sheets[i].places[n];
                const style = percent(at, sheets[i]);
                return (
                  <span key={key}>
                    <button
                      type="button"
                      data-page-key={key}
                      aria-pressed={key === chosen}
                      aria-label={`Page ${keys.indexOf(key) + 1}`}
                      onPointerDown={(e) => down(e, key)}
                      onClick={() => !dropped.current && onChoose(key === chosen ? null : key)}
                      className={[
                        'absolute overflow-hidden bg-shade motion-safe:transition-[left,top,width,height,opacity] motion-safe:duration-200',
                        key === chosen ? 'outline-3 outline-offset-3 outline-chalk' : 'hover:outline-2 hover:outline-offset-2 hover:outline-chalk/50',
                        drag?.key === key ? 'opacity-30' : '',
                      ].join(' ')}
                      style={style}
                    >
                      <Picture batch={batch} p={p} need={need} url={pictureOf(p)} />
                    </button>
                    {drag?.over === key && drag.key !== key && (
                      <span aria-hidden className="absolute w-1 rounded-full bg-chalk" style={{ top: style.top, height: style.height, left: drag.after ? `calc(${style.left} + ${style.width} + 6px)` : `calc(${style.left} - 10px)` }} />
                    )}
                  </span>
                );
              })}
            </div>
            <p className={CAPTION}>{i + 1}</p>
          </li>
        ))}
        {children}
      </ol>
      {lifted && (
        <div ref={ghost} aria-hidden className="pointer-events-none fixed top-0 left-0 z-50 w-16 shadow-[0_8px_20px_rgb(0_0_0/0.45)]" style={{ transform: 'translate(-200px, -200px)' }}>
          {pictureOf(lifted) && <img src={pictureOf(lifted)} alt="" className="block w-full" />}
        </div>
      )}
    </>
  );
}

interface TilesProps extends Pictures {
  batch: Batch;
  files: BatchFile[];
  included: BatchFile[];
  grey: boolean;
  /** What each will be called, or null if it's left out. */
  nameOf: (f: BatchFile) => string;
  /** Nothing to untick when there's only one. */
  onTick?: (f: BatchFile, on: boolean) => void;
  children?: ReactNode;
}

/** A tile for each file. */
export function FileTiles({ batch, files, included, grey, nameOf, onTick, need, pictureOf, children }: TilesProps) {
  return (
    <ol aria-label="Files" data-testid="export-files" className={`${LIST} ${files.length <= 2 ? ROOMY : USUAL} ${grey ? GREY : ''}`}>
      {files.map((f) => {
        const on = included.includes(f);
        const kept = f.info ? keptPages(f) : [];
        const pages = kept.length;
        const page = { id: f.id, page: kept[0]?.index ?? 0 };
        const size = f.info ? shapeOf(f, page.page) : { width: f.preview?.aspect ?? 0.707, height: 1 };
        const picture = (
          <span className="relative block bg-white shadow-[0_1px_2px_rgb(0_0_0/0.3),0_8px_20px_rgb(0_0_0/0.35)]" style={inTile(size)}>
            <span className={`absolute inset-0 block overflow-hidden motion-safe:transition-opacity ${on ? '' : 'opacity-35'}`}>{f.info ? <Picture batch={batch} p={page} need={need} url={pictureOf(page)} /> : <BlankPage />}</span>
            {onTick && (
              <span aria-hidden className={`absolute top-2 left-2 flex size-6 items-center justify-center rounded-full ring-2 ${on ? 'bg-case-ink text-cream ring-white' : 'bg-white/80 text-transparent ring-case-ink/50'}`}>
                {on && <Icon name="check" className="pop size-4" />}
              </span>
            )}
          </span>
        );
        return (
          <li key={f.id} className={TILE} data-testid="export-file" data-file={f.id}>
            {onTick ? (
              <label className="relative mx-auto block cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-offset-4 has-focus-visible:outline-chalk">
                <input type="checkbox" checked={on} onChange={(e) => onTick(f, e.target.checked)} aria-label={`File ${f.number}, ${f.name}`} className="absolute inset-0 z-10 size-full cursor-pointer appearance-none outline-none" />
                {picture}
              </label>
            ) : (
              <div className="mx-auto">{picture}</div>
            )}
            <p className={`${CAPTION} mx-auto max-w-[var(--tile-w)] truncate`} title={f.name}>
              {on ? nameOf(f) : 'Left out'}
              {pages > 1 && on ? `, ${pages} pages` : ''}
            </p>
          </li>
        );
      })}
      {children}
    </ol>
  );
}

/** The last tile: one more, please. */
export function AddTile({ onAdd }: { onAdd: () => void }) {
  return (
    <li className={TILE}>
      <button
        type="button"
        onClick={onAdd}
        className="mx-auto flex h-[var(--tile-h)] max-h-[212px] w-[calc(var(--tile-h)*0.707)] max-w-[150px] flex-col items-center justify-center gap-1.5 rounded border-2 border-dashed border-chalk/30 text-[14px] text-chalk-dim hover:border-chalk/60 hover:text-chalk motion-safe:transition-colors"
      >
        <Icon name="plus" className="size-6" />
        Add files
      </button>
      <p className={CAPTION}>&nbsp;</p>
    </li>
  );
}

/** A page's picture with its boxes on it. Asks for the picture when it comes into view. */
function Picture({ batch, p, url, need }: { batch: Batch; p: PageRef; url?: string; need: (p: PageRef) => void }) {
  const el = useRef<HTMLSpanElement>(null);
  const { id, page } = p;
  useEffect(() => {
    if (url || !el.current) return;
    const seen = new IntersectionObserver(([e]) => e.isIntersecting && need({ id, page }), { rootMargin: '200px' });
    seen.observe(el.current);
    return () => seen.disconnect();
  }, [url, need, id, page]);
  const f = batch.file(id)!;
  const rotation = shownPages(f)[page]?.rotation ?? 0;
  return (
    <span ref={el} className="absolute inset-0 block">
      {url ? <img src={url} alt="" draggable={false} className="fade-in absolute inset-0 size-full" /> : <BlankPage />}
      {boxesOn(f, page).map((r, i) => (
        <span key={i} className="absolute bg-redact" style={percent(toDisplayedRect(r, rotation), { width: 1, height: 1 })} />
      ))}
    </span>
  );
}
