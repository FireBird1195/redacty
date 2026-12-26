import { useEffect, useRef, useState } from 'react';
import type { Batch } from '../../batch/Batch';
import { downloadAll, estimateBytes, keptPages, pickFolder, saveBlob, sizeLabel, wayFor, whatIsReady, type Outcome } from '../../batch/downloads';
import type { BatchFile, BatchState } from '../../batch/types';
import { outputNames } from '../../export/outputName';
import type { ExportQuality } from '../../types/export';
import { Icon } from '../Icon';
import { btn, notice } from '../kit';

interface Props {
  batch: Batch;
  state: BatchState;
  toFolder: boolean;
  /** Working: the other files can't be opened until it's done. */
  onBusy: (busy: boolean) => void;
  onClose: () => void;
  onCheck: (id: string) => void;
  /** Offered at the end if this layout hasn't been saved. */
  onSaveLayout?: () => void;
  onMore: () => void;
}

const files = (n: number) => `${n} ${n === 1 ? 'file' : 'files'}`;

/**
 * Downloading everything. It sits over the page but not over the previews, so
 * each one can be seen getting its stamp.
 */
export function DownloadAll({ batch, state, toFolder, onBusy, onClose, onCheck, onSaveLayout, onMore }: Props) {
  const [quality, setQuality] = useState<ExportQuality>('balanced');
  const [keepNames, setKeepNames] = useState(false);
  const [progress, setProgress] = useState<{ index: number; within: number; total: number } | null>(null);
  const [outcome, setOutcome] = useState<(Outcome & { names: string[]; cancelled: boolean }) | null>(null);
  const abort = useRef<AbortController | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => () => abort.current?.abort(), []);
  // Each step starts with focus on its own first control.
  const step = outcome ? 'done' : progress ? 'working' : 'asking';
  useEffect(() => box.current?.focus({ preventScroll: true }), [step]);

  const ready = whatIsReady(state.files);
  const pages = ready.files.reduce((n, f) => n + keptPages(f).length, 0);
  const bytes = estimateBytes(pages, quality);
  const way = toFolder ? 'folder' : wayFor(ready.files.length, bytes);

  async function start() {
    const folder = toFolder ? await pickFolder() : undefined;
    if (folder === null) return;
    const controller = new AbortController();
    abort.current = controller;
    const list = ready.files;
    const names = outputNames(list, keepNames);
    onBusy(true);
    setProgress({ index: 0, within: 0, total: list.length });
    try {
      const result = await downloadAll({
        batch,
        files: list,
        names,
        quality,
        way,
        folder,
        signal: controller.signal,
        onProgress: (index, within) => setProgress({ index, within, total: list.length }),
      });
      setOutcome({ ...result, names, cancelled: controller.signal.aborted });
    } finally {
      setProgress(null);
      onBusy(false);
    }
  }

  return (
    <div className="absolute inset-0 z-30 flex items-start justify-center overflow-y-auto bg-night/85 p-4 sm:items-center" data-testid="download-all">
      <div
        ref={box}
        tabIndex={-1}
        role="dialog"
        aria-labelledby="download-all-title"
        onKeyDown={(e) => {
          if (e.key !== 'Escape' || progress) return;
          e.stopPropagation();
          onClose();
        }}
        className={`sheet-in w-full max-w-md border-t-[6px] bg-paper p-6 shadow-[0_24px_60px_rgb(0_0_0/0.5)] outline-none ${outcome && !outcome.cancelled ? 'border-teal' : 'border-manila'}`}
      >
        {step === 'asking' && (
          <>
            <p className="tw-label text-ink-2">Final step</p>
            <h2 id="download-all-title" className="mt-1 text-[22px] font-bold tracking-[-0.012em]">
              {ready.files.length === 0 ? 'Nothing to download yet' : `Download ${files(ready.files.length)}`}
            </h2>
            {ready.files.length === 0 ? (
              <p className="mt-2 text-ink-2">None of your files have anything blacked out. Redact something first, then come back.</p>
            ) : (
              <p className="mt-2" data-testid="download-how">
                {way === 'folder'
                  ? 'You pick a folder, and each file is saved in it.'
                  : way === 'zip'
                    ? `They come together in one zip file, ${sizeLabel(bytes)}, so your downloads stay tidy.`
                    : ready.files.length === 1
                      ? `It comes as a PDF, ${sizeLabel(bytes)}.`
                      : `They come as ${ready.files.length} separate PDFs, ${sizeLabel(bytes)}. Your browser may ask if that's OK.`}
              </p>
            )}
            {ready.unseen.length > 0 && (
              <div className={`${notice.warn} mt-4`} data-testid="unseen-warning">
                <p>
                  <span className="font-semibold">You haven't looked at {files(ready.unseen.length)} yet.</span> Automatic redaction can miss things, so give each one a quick look first.
                </p>
              </div>
            )}
            <LeftOut title="Left out, because nothing is blacked out in them" list={ready.empty} />
            <LeftOut title="Left out, because they won't open" list={ready.stuck} />
            <LeftOut title="Left out for now, because they're still being read" list={ready.reading} />
            {ready.files.length > 0 && (
              <>
                <fieldset className="mt-5">
                  <legend className="font-semibold">Quality</legend>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {(
                      [
                        ['balanced', 'Balanced', 'Fine for email'],
                        ['high', 'High resolution', 'For printing, larger'],
                      ] as const
                    ).map(([value, label, hint]) => (
                      <label key={value} className="flex cursor-pointer gap-2.5 rounded-[var(--radius-ctl)] p-2.5 ring-1 ring-rule ring-inset has-checked:ring-2 has-checked:ring-ink">
                        <input type="radio" name="all-quality" value={value} checked={quality === value} onChange={() => setQuality(value)} className="mt-1 accent-ink" />
                        <span>
                          <span className="block font-medium">{label}</span>
                          <span className="block text-[13px] text-ink-2">{hint}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <label className="mt-4 flex items-start gap-2.5">
                  <input type="checkbox" checked={keepNames} onChange={(e) => setKeepNames(e.target.checked)} className="mt-1 size-4 accent-ink" />
                  <span>
                    <span className="block font-medium">Keep the original names</span>
                    <span className={`block text-[13px] ${keepNames ? 'font-semibold text-error' : 'text-ink-2'}`}>
                      {keepNames ? 'Names often hold private details. Check them before you share.' : `Otherwise they're called ${outputNames(ready.files)[0]} and so on.`}
                    </span>
                  </span>
                </label>
              </>
            )}
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={onClose} className={btn.quiet}>
                {ready.files.length ? 'Cancel' : 'Back to editing'}
              </button>
              {ready.unseen.length > 0 && (
                <button type="button" onClick={() => onCheck(ready.unseen[0].id)} className={btn.primary}>
                  Check them
                </button>
              )}
              {ready.files.length > 0 && (
                <button type="button" onClick={() => void start()} className={ready.unseen.length ? btn.secondary : btn.gold} data-testid="download-all-start">
                  {ready.unseen.length ? 'Download anyway' : way === 'folder' ? 'Pick a folder' : 'Download'}
                </button>
              )}
            </div>
          </>
        )}

        {progress && (
          <div role="status" aria-live="polite">
            <h2 id="download-all-title" className="text-[22px] font-bold tracking-[-0.012em]">
              Making file {progress.index + 1} of {progress.total}…
            </h2>
            <p className="mt-1.5 text-ink-2">Each one is built, reopened and checked on this device.</p>
            <div aria-hidden className="mt-5 h-3 bg-shade">
              <div className="h-full bg-redact transition-[width] duration-150" style={{ width: `${((progress.index + progress.within) / progress.total) * 100}%` }} />
            </div>
            <div className="mt-6 flex justify-end">
              <button type="button" onClick={() => abort.current?.abort()} className={btn.secondary}>
                Stop
              </button>
            </div>
          </div>
        )}

        {outcome && (
          <>
            <div className="flex items-start justify-between gap-4">
              <h2 id="download-all-title" role="status" className="text-[22px] leading-tight font-bold tracking-[-0.012em]">
                {outcome.saved.length === 0 ? 'Nothing was saved' : `${files(outcome.saved.length)} ready to share`}
              </h2>
              {outcome.saved.length > 0 && <span className="stamp stamp-in shrink-0 text-[14px] !text-teal">Passed</span>}
            </div>
            <p className="mt-2 text-ink-2" data-testid="download-all-result">
              {outcome.saved.length === 0
                ? outcome.cancelled
                  ? 'You stopped it. Your boxes are unchanged.'
                  : 'Your boxes are unchanged, so you can try again.'
                : `${way === 'folder' ? 'Saved in the folder you picked.' : outcome.zips > 1 ? `Saved to your downloads in ${outcome.zips} zip files, to go easy on your device's memory.` : outcome.zips === 1 ? 'Saved to your downloads as redacted-files.zip.' : 'Saved to your downloads.'} Each one passed all 6 checks.${outcome.cancelled ? ' You stopped before the rest.' : ''}`}
            </p>
            {outcome.failed.length > 0 && (
              <div role="alert" className={`${notice.error} mt-4`}>
                <p className="font-semibold">{files(outcome.failed.length)} couldn't be made</p>
                <ul className="mt-1 space-y-1">
                  {outcome.failed.map((x) => {
                    const f = batch.file(x.id);
                    return (
                      <li key={x.id}>
                        <span className="font-mono text-[13px]">
                          {f?.number}. {f?.name}
                        </span>
                        : {x.why}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            <div className="mt-6 flex flex-col gap-2">
              {onSaveLayout && outcome.saved.length > 0 && (
                <button type="button" onClick={onSaveLayout} className={btn.gold}>
                  <Icon name="layouts" className="size-[18px]" />
                  Save this layout for next time
                </button>
              )}
              <button type="button" onClick={onMore} className={onSaveLayout && outcome.saved.length > 0 ? btn.secondary : btn.primary}>
                Open more files
              </button>
              <div className="flex justify-between gap-2">
                <button type="button" onClick={onClose} className={btn.quiet}>
                  Back to editing
                </button>
                {outcome.again.length > 0 && (
                  <button type="button" onClick={() => outcome.again.forEach((x, i) => window.setTimeout(() => saveBlob(x.blob, x.name), i * 250))} className={btn.quiet}>
                    Download again
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function LeftOut({ title, list }: { title: string; list: BatchFile[] }) {
  if (list.length === 0) return null;
  return (
    <div className="mt-3 text-[14px] text-ink-2">
      <p>{title}:</p>
      <ul className="mt-0.5 max-h-20 overflow-y-auto font-mono text-[13px]">
        {list.map((f) => (
          <li key={f.id} className="truncate">
            {f.number}. {f.name}
          </li>
        ))}
      </ul>
    </div>
  );
}
