/**
 * Puts several photos in one PDF. The pages on the left are laid out by the
 * same sums as the finished file, so what you see is what you get; the choices
 * on the right are the few people know from a print dialog.
 *
 * Used for photos open side by side, and for photos opened as one document.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { nameLooksPrivate } from '../../export/outputName';
import { cellsOf, fitIn, intoPages, PAPERS, paperSize, usualSetup, type PageSetup, type Place } from '../../export/pageSetup';
import { toDisplayedRect } from '../../geometry/coords';
import { holdBackground } from '../../state/backgroundGate';
import type { ExportProgress, ExportQuality, ExportResult } from '../../types/export';
import { ExportSteps } from '../components/ExportSteps';
import { OutputPreview } from '../components/OutputPreview';
import { Icon } from '../Icon';
import { btn, link, notice } from '../kit';
import { useFocusTrap } from '../useFocusTrap';
import type { PhotoItem } from './photoItems';

interface Props {
  photos: PhotoItem[];
  defaultName?: string;
  onClose: () => void;
  /** Go and look at this photo first. */
  onCheck: (id: string) => void;
  onSaved: (ids: string[]) => void;
  onHome: (saved: boolean) => void;
  next?: { label: string; onNext: () => void };
}

const photosLabel = (n: number) => `${n} ${n === 1 ? 'photo' : 'photos'}`;

export function CombinePhotos({ photos, defaultName = 'redacted-photos.pdf', onClose, onCheck, onSaved, onHome, next }: Props) {
  const [setup, setSetup] = useState<PageSetup>(() => usualSetup(photos.map((p) => p.aspect)));
  const [order, setOrder] = useState<string[]>([]);
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  const [chosen, setChosen] = useState<string | null>(null);
  const [quality, setQuality] = useState<ExportQuality>('balanced');
  const [name, setName] = useState(defaultName);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ExportResult | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  // The person's order, with any photo that finished opening since at the end.
  const known = order.flatMap((id) => photos.find((p) => p.id === id) ?? []);
  const all = [...known, ...photos.filter((p) => !order.includes(p.id))];
  const list = all.filter((p) => !left.has(p.id));
  const at = list.findIndex((p) => p.id === chosen);
  const change = (c: Partial<PageSetup>) => setSetup((s) => ({ ...s, ...c }));

  function move(by: 1 | -1) {
    const ids = list.map((p) => p.id);
    [ids[at], ids[at + by]] = [ids[at + by], ids[at]];
    setOrder([...ids, ...all.filter((p) => left.has(p.id)).map((p) => p.id)]);
  }

  async function start() {
    const release = holdBackground();
    const controller = new AbortController();
    abort.current = controller;
    setProgress({ phase: 'rendering', done: 0, total: list.length });
    try {
      const { exportPhotosPdf } = await import('../../export/photosPdf');
      setResult(await exportPhotosPdf({ photos: list.map((p) => p.photo), setup, quality, outputName: name, signal: controller.signal, onProgress: setProgress }));
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'The PDF could not be made.');
    } finally {
      setProgress(null);
      abort.current = null;
      release();
    }
  }

  if (result) return <OutputPreview result={result} onBack={onClose} onHome={onHome} onSaved={() => onSaved(list.map((p) => p.id))} next={next} />;

  const pages = intoPages(list, setup.perPage);
  const bare = list.filter((p) => p.photo.boxes.length === 0);
  const undecided = list.filter((p) => p.pending > 0);
  const unseen = list.filter((p) => p.unseen);
  const check = unseen[0] ?? undecided[0] ?? bare[0];
  const waiting = list.filter((p) => p.waiting).length;
  const namePrivate = nameLooksPrivate(name);

  return (
    <Sheet onEscape={progress ? undefined : onClose} narrow={!!progress || !!error}>
      <div className="border-b border-rule px-5 pt-4 pb-3 sm:px-6">
        <h2 id="combine-title" className="text-[22px] leading-tight font-bold tracking-[-0.012em]">
          Photos in one PDF
        </h2>
        {!progress && !error && (
          <p className="mt-0.5 text-[14px] text-ink-2" data-testid="combine-summary" role="status">
            {photosLabel(list.length)} on {pages.length} {PAPERS[setup.paper].name} {pages.length === 1 ? 'page' : 'pages'}
          </p>
        )}
      </div>
      {error ? (
        <div className="p-5 sm:px-6">
          <p role="alert" className={notice.error}>
            {error}
          </p>
          <p className="mt-3 text-ink-2">No file was created. Your boxes are unchanged.</p>
          <div className="mt-6 flex justify-end">
            <button type="button" onClick={() => setError(null)} className={btn.secondary}>
              Back
            </button>
          </div>
        </div>
      ) : progress ? (
        <div className="px-5 pb-5 sm:px-6">
          <ExportSteps progress={progress} what="photos" onCancel={() => abort.current?.abort()} />
        </div>
      ) : (
        <>
          <div className="min-h-0 flex-1 overflow-y-auto md:flex md:overflow-hidden">
            <div className="flex min-w-0 flex-col bg-desk md:flex-1">
              <ol
                aria-label="Pages"
                data-testid="combine-pages"
                className="flex min-h-0 gap-4 overflow-x-auto p-4 md:flex-1 md:flex-wrap md:content-start md:justify-center md:gap-5 md:overflow-y-auto md:p-5"
              >
                {pages.map((page, i) => (
                  <PageSheet key={i} setup={setup} number={i + 1} big={pages.length <= 2}>
                    {page.map((p, n) => {
                      const place = list.indexOf(p) + 1;
                      return <PhotoOnPage key={p.id} p={p} cell={cellsOf(setup)[n]} setup={setup} place={place} chosen={p.id === chosen} onChoose={() => setChosen(p.id === chosen ? null : p.id)} />;
                    })}
                  </PageSheet>
                ))}
              </ol>
              <div className="ed-dark flex min-h-12 shrink-0 flex-wrap items-center justify-center gap-1 bg-night px-3 py-1.5 text-[14px]">
                {at >= 0 ? (
                  <>
                    <button type="button" onClick={() => move(-1)} disabled={at === 0} className={btn.quiet}>
                      <Icon name="chevronLeft" className="size-4" />
                      Earlier
                    </button>
                    <span className="px-1 tabular-nums" role="status">
                      Photo {at + 1} of {list.length}
                    </span>
                    <button type="button" onClick={() => move(1)} disabled={at === list.length - 1} className={btn.quiet}>
                      Later
                      <Icon name="chevronRight" className="size-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLeft(new Set([...left, chosen!]));
                        setChosen(null);
                      }}
                      disabled={list.length === 1}
                      className={btn.quiet}
                    >
                      Leave out
                    </button>
                  </>
                ) : (
                  <span className="text-chalk-dim">{list.length > 1 ? 'Pick a photo to move it or leave it out' : ''}</span>
                )}
                {left.size > 0 && at < 0 && (
                  <button type="button" onClick={() => setLeft(new Set())} className={btn.quiet}>
                    Put back {left.size}
                  </button>
                )}
              </div>
            </div>
            <div className="px-5 py-4 md:w-[312px] md:shrink-0 md:overflow-y-auto md:border-l md:border-rule md:px-6">
              {(bare.length > 0 || undecided.length > 0 || unseen.length > 0) && (
                <div className={`${notice.warn} mb-4 space-y-1`} data-testid="combine-warning">
                  {bare.length > 0 && <p>{bare.length === list.length ? 'Nothing is blacked out yet.' : `Nothing is blacked out in ${photosLabel(bare.length)}.`}</p>}
                  {undecided.length > 0 && <p>{photosLabel(undecided.length)} {undecided.length === 1 ? 'has' : 'have'} suggestions you haven't decided on. They won't be hidden.</p>}
                  {unseen.length > 0 && <p>You haven't looked at {photosLabel(unseen.length)} since boxes were added.</p>}
                  <button type="button" onClick={() => onCheck(check.id)} className={link}>
                    Check now
                  </button>
                </div>
              )}
              <Pills
                legend="Paper"
                value={setup.paper}
                onPick={(paper) => change({ paper })}
                options={[
                  ['a4', 'A4'],
                  ['letter', 'US Letter'],
                ]}
              />
              <Pills
                legend="Direction"
                value={setup.landscape ? 'landscape' : 'portrait'}
                onPick={(v) => change({ landscape: v === 'landscape' })}
                options={[
                  ['portrait', 'Portrait', <PaperShape key="p" />],
                  ['landscape', 'Landscape', <PaperShape key="l" wide />],
                ]}
              />
              <Pills
                legend="Photos on each page"
                value={String(setup.perPage)}
                onPick={(v) => change({ perPage: Number(v) as PageSetup['perPage'] })}
                options={[
                  ['1', '1'],
                  ['2', '2'],
                  ['4', '4'],
                ]}
                hint={setup.perPage === 2 ? 'Good for the front and back of a card.' : undefined}
              />
              <Pills
                legend="Quality"
                value={quality}
                onPick={setQuality}
                options={[
                  ['balanced', 'Smaller file'],
                  ['high', 'Sharper'],
                ]}
              />
              <label className="block">
                <span className="text-[14px] font-semibold">File name</span>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  spellCheck={false}
                  autoComplete="off"
                  className="mt-1.5 block h-10 w-full rounded-[var(--radius-ctl)] bg-paper px-3 font-mono text-[14px] ring-1 ring-rule-strong ring-inset focus:ring-2 focus:ring-ink focus:outline-none"
                />
                {namePrivate && <span className="mt-1 block text-[13px] font-semibold text-error">This name seems to contain a private detail. Change it before you share.</span>}
              </label>
            </div>
          </div>
          <div className="flex items-center justify-end gap-2 border-t border-rule px-5 py-3 sm:px-6">
            {waiting > 0 && <p className="mr-auto text-[13px] text-ink-2">Still reading {photosLabel(waiting)}…</p>}
            <button type="button" onClick={onClose} className={btn.quiet}>
              Cancel
            </button>
            <button type="button" onClick={() => void start()} disabled={waiting > 0 || list.length === 0} className={btn.gold} data-testid="combine-start">
              Create PDF
            </button>
          </div>
        </>
      )}
    </Sheet>
  );
}

function Sheet({ onEscape, narrow, children }: { onEscape?: () => void; narrow: boolean; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useFocusTrap(box, { onEscape });
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-night/80 sm:items-center sm:p-4" role="presentation">
      <div
        ref={box}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="combine-title"
        className={`sheet-in flex max-h-[94dvh] w-full flex-col border-t-[6px] border-manila bg-paper shadow-[0_24px_60px_rgb(0_0_0/0.5)] outline-none ${narrow ? 'max-w-md' : 'max-w-4xl md:h-[min(680px,94dvh)]'}`}
      >
        {children}
      </div>
    </div>
  );
}

const percent = (part: Place, whole: { width: number; height: number }): CSSProperties => ({
  left: `${(part.x / whole.width) * 100}%`,
  top: `${(part.y / whole.height) * 100}%`,
  width: `${(part.width / whole.width) * 100}%`,
  height: `${(part.height / whole.height) * 100}%`,
});

/** One sheet of paper. Phones show them in a row that scrolls sideways. */
function PageSheet({ setup, number, big, children }: { setup: PageSetup; number: number; big: boolean; children: ReactNode }) {
  const { width, height } = paperSize(setup);
  const size = setup.landscape ? (big ? 'h-[180px] md:h-[250px]' : 'h-[180px] md:h-[165px]') : big ? 'h-[250px] md:h-[390px]' : 'h-[250px] md:h-[235px]';
  return (
    <li className="shrink-0 first:ml-auto last:mr-auto md:first:ml-0 md:last:mr-0" data-testid="combine-page">
      <div className={`relative bg-white shadow-[0_2px_4px_rgb(0_0_0/0.3),0_8px_20px_rgb(0_0_0/0.35)] ${size}`} style={{ aspectRatio: width / height }}>
        {children}
      </div>
      <p className="mt-1.5 text-center font-mono text-[12px] text-chalk-dim">Page {number}</p>
    </li>
  );
}

interface OnPageProps {
  p: PhotoItem;
  cell: Place;
  setup: PageSetup;
  place: number;
  chosen: boolean;
  onChoose: () => void;
}

function PhotoOnPage({ p, cell, setup, place, chosen, onChoose }: OnPageProps) {
  return (
    <button
      type="button"
      aria-pressed={chosen}
      aria-label={`Photo ${place}`}
      onClick={onChoose}
      className={`absolute overflow-hidden bg-shade outline-offset-2 ${chosen ? 'outline-3 outline-gold' : 'hover:outline-2 hover:outline-ink/50'}`}
      style={percent(fitIn(cell, p.aspect), paperSize(setup))}
    >
      {p.url && <img src={p.url} alt="" draggable={false} className="absolute inset-0 size-full" />}
      {p.photo.boxes.map((r, i) => (
        <span key={i} className="absolute bg-redact" style={percent(toDisplayedRect(r, p.photo.rotation), { width: 1, height: 1 })} />
      ))}
    </button>
  );
}

const PaperShape = ({ wide = false }: { wide?: boolean }) => <span aria-hidden className={`block border-[1.5px] border-current ${wide ? 'h-3 w-4' : 'h-4 w-3'}`} />;

interface PillsProps<T extends string> {
  legend: string;
  value: T;
  options: [value: T, label: string, picture?: ReactNode][];
  onPick: (value: T) => void;
  hint?: string;
}

/** A short row of choices, all in view. */
function Pills<T extends string>({ legend, value: picked, options, onPick, hint }: PillsProps<T>) {
  return (
    <fieldset className="mb-4">
      <legend className="text-[14px] font-semibold">{legend}</legend>
      <div className="mt-1.5 flex gap-2">
        {options.map(([value, label, picture]) => (
          <label
            key={value}
            className="flex h-10 flex-1 cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-ctl)] px-2 text-[14px] whitespace-nowrap ring-1 ring-rule-strong ring-inset hover:bg-shade has-checked:bg-ink has-checked:text-paper has-checked:ring-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
          >
            <input type="radio" name={legend} value={value} checked={picked === value} onChange={() => onPick(value)} className="sr-only" />
            {picture}
            {label}
          </label>
        ))}
      </div>
      {hint && <p className="mt-1 text-[13px] text-ink-2">{hint}</p>}
    </fieldset>
  );
}
