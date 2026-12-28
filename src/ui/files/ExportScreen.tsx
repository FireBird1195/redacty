/**
 * The one place files are exported from: one file or many, as one PDF or
 * apart. What comes out is on the left; the few choices are on the right, and
 * every one of them already has a sensible answer.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { Batch } from '../../batch/Batch';
import { canSaveToFolder, downloadAll, estimateBytes, estimatePdf, pickFolder, sizeLabel, wayFor, type Outcome as Saved } from '../../batch/downloads';
import { makeFile, pagesToExport } from '../../batch/makeFile';
import { shownPages } from '../../batch/same';
import type { BatchFile, BatchState } from '../../batch/types';
import { nameLooksPrivate, tidyFileName } from '../../export/outputName';
import { exportScale } from '../../export/exportPipeline';
import { AS_IT_IS, CUSTOM_LIMITS, dimensions, PAPERS, type PageSetup, type Paper, type PerPage, type Size, type Unit } from '../../export/pageSetup';
import { photoPixels } from '../../export/photo';
import { holdBackground } from '../../state/backgroundGate';
import { FORMATS, PHOTO_LONGEST, QUALITY_DPI, type ExportProgress, type ExportQuality, type ExportResult, type PhotoSize } from '../../types/export';
import { Dropdown, type Option } from '../components/Dropdown';
import { ExportSteps } from '../components/ExportSteps';
import { OutputPreview } from '../components/OutputPreview';
import { Segments } from '../components/Segments';
import { calm } from '../calm';
import { Icon } from '../Icon';
import { btn, field, fieldLabel, link, notice } from '../kit';
import { BEHIND } from '../components/Backdrop';
import { useFocusTrap } from '../useFocusTrap';
import { AllSaved } from './AllSaved';
import { AddTile, FileTiles, PdfPages } from './ExportPages';
import { customText, inUnit, moved, workOut, type ExportPlan, type Outcome } from './exportPlan';
import { keyOf, usePagePictures } from './usePagePictures';

const PAPER_LINES: [paper: Exclude<Paper, 'same' | 'custom'>, line: string, rule?: true][] = [
  ['a4', 'Everyday letters and forms', true],
  ['letter', 'Everyday paper in the US'],
  ['legal', 'Longer US contracts'],
  ['a5', 'Receipts and booklets', true],
  ['a6', 'Postcards and slips'],
  ['photo', 'Standard photo prints'],
  ['a3', 'Wide tables and posters', true],
  ['tabloid', 'The US size close to A3'],
];
const paperOptions = (unit: Unit): Option<Paper>[] => [
  { value: 'same', label: 'Same as original', line: 'Keeps every page as it is' },
  ...PAPER_LINES.map(([value, line, rule]) => ({ value, label: PAPERS[value].name, detail: dimensions(value, AS_IT_IS.custom, unit), line, rule })),
  { value: 'custom', label: 'Custom', line: 'Your own width and height', rule: true },
];
const QUALITY_OPTIONS: Option<ExportQuality>[] = [
  { value: 'smallest', label: 'Smallest', detail: '100 DPI', line: 'For strict upload limits. Small print may blur' },
  { value: 'standard', label: 'Standard', detail: '150 DPI', line: 'Good for email, WhatsApp and screens' },
  { value: 'high', label: 'High', detail: '220 DPI', line: 'Clear when zoomed in' },
  { value: 'print', label: 'Print', detail: '300 DPI', line: 'For printing and official scans' },
];
const PHOTO_OPTIONS: Option<PhotoSize>[] = [
  { value: 'full', label: 'Full size', line: 'As sharp as the original' },
  { value: 'medium', label: 'Medium', line: 'Good for sharing and most forms' },
  { value: 'small', label: 'Small', line: 'For strict upload limits' },
];
const pixels = ({ width, height }: Size) => `${width.toLocaleString('en')} × ${height.toLocaleString('en')}`;

/** What just opened, in view, without moving more than needed. */
const showIt = (el: HTMLElement | null) => el?.scrollIntoView({ block: 'nearest' });

const count = (n: number, thing: string) => `${n} ${n === 1 ? thing : `${thing}s`}`;

interface Props {
  batch: Batch;
  state: BatchState;
  plan: ExportPlan;
  onPlan: (change: Partial<ExportPlan>) => void;
  onClose: () => void;
  /** Look at this file first, on the page that needs it. */
  onCheck: (id: string, page: number) => void;
  /** Pick more files to put in. */
  onAdd: () => void;
  /** Open more files, now these are done. */
  onMore: () => void;
  /** Offered at the end if this layout hasn't been saved. */
  onSaveLayout?: () => void;
  onHome: (saved: boolean) => void;
  /** After downloading only the file on screen: the next one. */
  next?: { label: string; onNext: () => void };
}

export function ExportScreen({ batch, state, plan, onPlan, onClose, onCheck, onAdd, onMore, onSaveLayout, onHome, next }: Props) {
  const { files, currentId } = state;
  const out = workOut(batch, files, plan);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [many, setMany] = useState<{ index: number; within: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ file: ExportResult; ids: string[] } | null>(null);
  const [saved, setSaved] = useState<(Saved & { cancelled: boolean; toFolder: boolean; locked: boolean }) | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const working = !!progress || !!many;
  const pictures = usePagePictures(batch, working || !!result || !!saved);
  const oneFile = out.as === 'one' || out.included.length === 1;
  const name = plan.name === undefined ? out.name : tidyFileName(plan.name, out.formats[0]);

  async function start() {
    const controller = new AbortController();
    setError(null);
    if (!oneFile) {
      const folder = plan.toFolder ? await pickFolder() : undefined;
      if (folder === null) return;
      abort.current = controller;
      const list = out.included;
      setMany({ index: 0, within: 0, total: list.length });
      try {
        const way = folder ? 'folder' : wayFor(list.length, bytesOf(batch, out, plan));
        const done = await downloadAll({
          batch,
          files: list,
          names: out.names,
          setup: out.setup,
          quality: plan.quality,
          photosAsPdf: plan.photosAsPdf,
          photoSize: plan.photoSize,
          grey: plan.grey,
          password: out.password,
          way,
          folder,
          signal: controller.signal,
          onProgress: (index, within) => setMany({ index, within, total: list.length }),
        });
        setSaved({ ...done, cancelled: controller.signal.aborted, toFolder: !!folder, locked: !!out.password });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'The files could not be made.');
      } finally {
        setMany(null);
      }
      return;
    }
    abort.current = controller;
    // The QR code check and the image reader wait while the file is made.
    const release = holdBackground();
    const pages = out.asPages ? out.pages : pagesToExport(out.included[0]);
    setProgress({ phase: 'rendering', done: 0, total: pages.length });
    try {
      const file = await makeFile(batch, {
        pages,
        format: out.formats[0],
        setup: out.setup,
        quality: plan.quality,
        photoSize: plan.photoSize,
        grey: plan.grey,
        password: out.password,
        outputName: name,
        signal: controller.signal,
        onProgress: setProgress,
      });
      setResult({ file, ids: [...new Set(pages.map((p) => p.id))] });
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'The file could not be made.');
    } finally {
      setProgress(null);
      abort.current = null;
      release();
    }
  }

  if (result)
    return (
      <OutputPreview
        result={result.file}
        onBack={onClose}
        onHome={onHome}
        onSaved={() => {
          result.ids.forEach((id) => batch.markSaved(id));
          batch.finishCurrent();
        }}
        next={files.length > 1 && result.ids.length === 1 && result.ids[0] === currentId ? next : undefined}
      />
    );
  if (saved)
    return (
      <Shell title={saved.saved.length === 0 ? 'Nothing was saved' : `${count(saved.saved.length, 'file')} ready to share`} small passed={saved.saved.length > 0} onClose={onClose}>
        <AllSaved outcome={saved} fileOf={(id) => batch.file(id)} onClose={onClose} onMore={onMore} onSaveLayout={onSaveLayout} />
      </Shell>
    );
  if (error)
    return (
      <Shell title="Export" small onClose={() => setError(null)}>
        <div className="p-6">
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
      </Shell>
    );
  if (progress)
    return (
      <Shell title="Export" small>
        <div className="px-6 pb-6">
          <ExportSteps progress={progress} what={out.formats[0] === 'pdf' ? 'pdf' : 'photo'} onCancel={() => abort.current?.abort()} />
        </div>
      </Shell>
    );
  if (many)
    return (
      <Shell title={`Making file ${many.index + 1} of ${many.total}…`} small>
        <div role="status" className="px-6 pb-6">
          <p className="text-ink-2">Each one is built, reopened and checked on this device.</p>
          <div aria-hidden className="mt-5 h-3 bg-shade">
            <div className="h-full bg-redact transition-[width] duration-150 motion-reduce:transition-none" style={{ width: `${((many.index + many.within) / many.total) * 100}%` }} />
          </div>
          <div className="mt-6 flex justify-end">
            <button type="button" onClick={() => abort.current?.abort()} className={btn.secondary}>
              Cancel
            </button>
          </div>
        </div>
      </Shell>
    );

  const nothing = out.asPages ? out.pages.length === 0 && out.waiting.length === 0 : out.included.length === 0;
  return (
    <Shell title="Export" onClose={onClose}>
      <div className="flex min-h-0 flex-1 flex-col max-md:overflow-y-auto md:flex-row">
        <div className="flex min-w-0 shrink-0 flex-col bg-desk md:min-h-0 md:flex-1">
          <Preview batch={batch} files={files} currentId={currentId} out={out} plan={plan} onPlan={onPlan} onAdd={onAdd} pictures={pictures} />
        </div>
        <Settings batch={batch} files={files} out={out} plan={plan} onPlan={onPlan} onCheck={onCheck} name={name} oneFile={oneFile} />
      </div>
      <div className="flex shrink-0 items-center gap-2 border-t border-rule px-5 py-3 pb-[max(12px,env(safe-area-inset-bottom))] md:px-6">
        <p role="status" data-testid="export-summary" className="mr-auto min-w-0 text-[14px] leading-snug text-ink-2 tabular-nums">
          {out.waiting.length > 0 ? `Still reading ${count(out.waiting.length, 'file')}…` : out.problem ? (out.problem === 'password' ? 'Type a password first' : 'Check the settings first') : nothing ? 'Nothing picked yet' : summary(batch, out, plan, oneFile)}
        </p>
        <button type="button" onClick={onClose} className={`${btn.quiet} max-sm:hidden`}>
          Cancel
        </button>
        <button type="button" onClick={() => void start()} disabled={nothing || !!out.problem || out.waiting.length > 0} className={`${btn.gold} h-10 px-6`} data-testid="export-start">
          Export
        </button>
      </div>
    </Shell>
  );
}

const bytesOf = (batch: Batch, out: Outcome, plan: ExportPlan) =>
  out.asPages ? estimatePdf(batch, out.pages, plan.quality, out.setup) : estimateBytes(batch, out.included, { quality: plan.quality, setup: out.setup, photosAsPdf: plan.photosAsPdf, photoSize: plan.photoSize });

function summary(batch: Batch, out: Outcome, plan: ExportPlan, oneFile: boolean): string {
  const bytes = bytesOf(batch, out, plan);
  const locked = out.password ? ', locked' : '';
  if (out.asPages) return `${count(out.sheets.length, 'page')}, ${sizeLabel(bytes)}${locked}`;
  const zip = !oneFile && !plan.toFolder && wayFor(out.included.length, bytes) === 'zip';
  return `${count(out.included.length, 'file')}, ${sizeLabel(bytes)}${locked}${zip ? ', in one zip' : ''}`;
}

interface PreviewProps {
  batch: Batch;
  files: BatchFile[];
  currentId: string;
  out: Outcome;
  plan: ExportPlan;
  onPlan: (change: Partial<ExportPlan>) => void;
  onAdd: () => void;
  pictures: ReturnType<typeof usePagePictures>;
}

function Preview({ batch, files, currentId, out, plan, onPlan, onAdd, pictures }: PreviewProps) {
  const [picked, setPicked] = useState<string | null>(null);
  const keys = out.pages.map(keyOf);
  const at = picked === null ? -1 : keys.indexOf(picked);
  const chosen = at >= 0 ? picked : null;
  const strip = 'ed-dark flex min-h-12 shrink-0 items-center justify-center gap-1 bg-night px-3 text-[14px]';
  const tiles = useRef<HTMLDivElement>(null);
  const ticked = out.included.length;
  const only = out.usable.length > 1 && !out.asPages && out.usable.some((f) => f.id === currentId);
  const tickAll = (on: (f: BatchFile) => boolean) => onPlan({ ticked: Object.fromEntries(out.usable.map((f) => [f.id, on(f)])) });

  return (
    <div ref={tiles} className="contents">
      {out.asPages ? (
        <PdfPages
          {...pictures}
          batch={batch}
          pages={out.pages}
          sheets={out.sheets}
          perPage={out.setup.paper === 'same' ? 1 : out.setup.perPage}
          grey={plan.grey}
          chosen={chosen}
          onChoose={setPicked}
          onMove={(from, before) => onPlan({ order: [...moved(out.pages, from, before), ...out.leftOut.map(keyOf)] })}
        >
          <AddTile onAdd={onAdd} />
        </PdfPages>
      ) : (
        <FileTiles
          {...pictures}
          batch={batch}
          files={out.usable}
          included={out.included}
          grey={plan.grey}
          nameOf={(f) => (files.length === 1 ? (plan.name === undefined ? out.name : tidyFileName(plan.name, out.formats[0])) : (out.names[out.included.indexOf(f)] ?? ''))}
          onTick={files.length > 1 ? (f, on) => onPlan({ ticked: { ...Object.fromEntries(out.usable.map((u) => [u.id, out.included.includes(u)])), [f.id]: on } }) : undefined}
        >
          <AddTile onAdd={onAdd} />
        </FileTiles>
      )}
      {chosen !== null ? (
        <div className={strip}>
          <button type="button" onClick={() => onPlan({ order: [...moved(out.pages, chosen, keys[at - 1]), ...out.leftOut.map(keyOf)] })} disabled={at === 0} className={btn.quiet}>
            <Icon name="chevronLeft" className="size-4" />
            Earlier
          </button>
          <span className="px-1 whitespace-nowrap tabular-nums" role="status">
            {at + 1} of {keys.length}
          </span>
          <button type="button" onClick={() => onPlan({ order: [...moved(out.pages, chosen, keys[at + 2] ?? null), ...out.leftOut.map(keyOf)] })} disabled={at === keys.length - 1} className={btn.quiet}>
            Later
            <Icon name="chevronRight" className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              onPlan({ left: new Set([...plan.left, chosen]) });
              setPicked(null);
            }}
            disabled={keys.length === 1}
            className={btn.quiet}
          >
            Leave out
          </button>
        </div>
      ) : (
        (out.asPages ? keys.length > 1 || out.leftOut.length > 0 : only) && (
          <div className={`${strip} text-chalk-dim ${out.asPages ? '' : 'h-16'}`}>
            {out.asPages ? (
              <>
                {keys.length > 1 && (
                  <span>
                    <span className="max-md:hidden">Drag to reorder, or pick a page</span>
                    <span className="md:hidden">Tap a page to move it or leave it out</span>
                  </span>
                )}
                {out.leftOut.length > 0 && (
                  <button type="button" onClick={() => onPlan({ left: new Set() })} className={btn.quiet}>
                    Put back {out.leftOut.length}
                  </button>
                )}
              </>
            ) : (
              <>
                <Segments
                  strip
                  label="Which files"
                  value={ticked === out.usable.length ? 'all' : ticked === 1 && out.included[0].id === currentId ? 'open' : undefined}
                  onPick={(which) => {
                    tickAll((f) => which === 'all' || f.id === currentId);
                    // It may be out of sight at the far end of the row.
                    if (which === 'open') tiles.current?.querySelector(`[data-file="${currentId}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: calm() ? 'auto' : 'smooth' });
                  }}
                  options={[
                    ['all', `All ${out.usable.length} files`],
                    ['open', 'Only the open file'],
                  ]}
                />
              </>
            )}
          </div>
        )
      )}
    </div>
  );
}

interface SettingsProps {
  batch: Batch;
  files: BatchFile[];
  out: Outcome;
  plan: ExportPlan;
  onPlan: (change: Partial<ExportPlan>) => void;
  onCheck: (id: string, page: number) => void;
  name: string;
  oneFile: boolean;
}

function Settings({ batch, files, out, plan, onPlan, onCheck, name, oneFile }: SettingsProps) {
  const [more, setMore] = useState(out.problem === 'range' || out.problem === 'password');
  const single = files.length === 1 ? files[0] : null;
  const pdf = out.formats.includes('pdf');
  const photos = out.usable.filter((f) => f.photo);
  const setup = (c: Partial<PageSetup>) => onPlan({ setup: { ...plan.setup, ...c } });
  const onPaper = pdf && out.setup.paper !== 'same';
  const folder = !oneFile && canSaveToFolder();
  const papers = paperOptions(plan.unit);
  const paper = papers.find((o) => o.value === out.setup.paper)!;
  const sizes = photoSizes(out, single?.photo ? single : null);
  const turnable = onPaper && out.setup.paper !== 'custom';
  const someDocs = out.included.some((f) => !f.photo);

  return (
    <div className="space-y-5 px-5 py-5 md:w-[368px] md:shrink-0 md:overflow-y-auto md:border-l md:border-rule md:px-6 md:py-6">
      <Notice batch={batch} files={files} out={out} onCheck={onCheck} />
      {files.length > 1 && (
        <Segments
          label="Save as"
          value={out.as}
          onPick={(as) => onPlan({ as })}
          options={[
            ['one', 'One PDF'],
            ['separate', 'Separate files'],
          ]}
        />
      )}
      {photos.length > 0 && out.as === 'separate' && (
        <Segments
          label={single ? 'Save as' : 'Photos'}
          value={plan.photosAsPdf ? 'pdf' : 'photo'}
          onPick={(v) => onPlan({ photosAsPdf: v === 'pdf' })}
          options={[
            ['photo', single?.photo ? `Photo (${FORMATS[single.photo].name})` : 'Stay photos'],
            ['pdf', single ? 'PDF' : 'Become PDFs'],
          ]}
        />
      )}
      {pdf && (
        <>
          <div>
            <Dropdown
              label="Page size"
              value={out.setup.paper}
              options={papers}
              onPick={(p) => setup({ paper: p })}
              hint={paper.value === 'custom' ? undefined : (paper.detail ?? paper.line)}
              footer={<UnitSwitch unit={plan.unit} onUnit={(unit) => onPlan(inUnit(plan, unit))} />}
            />
            {paper.value === 'custom' && <CustomSize plan={plan} onPlan={onPlan} bad={out.problem === 'size'} />}
          </div>
          <Dropdown label="Quality" value={plan.quality} options={QUALITY_OPTIONS} onPick={(quality) => onPlan({ quality })} hint={<QualityHint quality={plan.quality} setup={out.setup} />} />
        </>
      )}
      {sizes.length > 1 && (
        <Dropdown
          label="Photo size"
          value={plan.photoSize}
          options={sizes}
          onPick={(photoSize) => onPlan({ photoSize })}
          hint={sizes.find((o) => o.value === plan.photoSize)?.detail ? `${sizes.find((o) => o.value === plan.photoSize)!.detail} pixels` : 'As sharp as the original'}
        />
      )}
      {oneFile ? (
        <NameField key={out.formats[0]} name={name} onName={(n) => onPlan({ name: n })} />
      ) : (
        <div>
          <p className={fieldLabel}>File names</p>
          <p className={`text-[14px] ${plan.keepNames ? 'font-semibold text-error' : 'text-ink-2'}`} data-testid="export-names">
            {plan.keepNames ? 'Names often hold private details. Check them before you share.' : out.names.length ? `${out.names[0]} and so on` : ''}
          </p>
        </div>
      )}
      <div className="border-t border-rule pt-2">
        <button type="button" aria-expanded={more} onClick={() => setMore((m) => !m)} className="flex h-10 w-full items-center justify-between text-[14px] font-semibold">
          More options
          <Icon name="chevronDown" className={`size-4 text-ink-2 motion-safe:transition-transform ${more ? 'rotate-180' : ''}`} />
        </button>
        {more && (
          <div ref={showIt} className="fade-in space-y-5 pt-3 pb-1">
            {single?.info && pdf && single.info.pageCount > 1 && (
              <div>
                <Segments
                  label="Pages"
                  value={plan.which}
                  onPick={(which) => onPlan({ which })}
                  options={[
                    ['all', 'All'],
                    ['current', 'Open page'],
                    ['some', 'Some'],
                  ]}
                />
                {plan.which === 'some' && <RangeField range={plan.range} last={single.info.pageCount} bad={out.problem === 'range'} onRange={(range) => onPlan({ range })} />}
              </div>
            )}
            {turnable && (
              <Segments
                label="Direction"
                value={out.setup.direction}
                onPick={(direction) => setup({ direction })}
                options={[
                  ['auto', 'Auto'],
                  ['portrait', 'Portrait'],
                  ['landscape', 'Landscape'],
                ]}
              />
            )}
            {onPaper && (
              <>
                <Segments
                  label="On each page"
                  value={String(out.setup.perPage) as `${PerPage}`}
                  onPick={(n) => setup({ perPage: Number(n) as PerPage })}
                  options={(['1', '2', '4', '6', '9'] as const).map((n) => [n, n])}
                />
                <Segments
                  label="Margins"
                  value={out.setup.margins}
                  onPick={(margins) => setup({ margins })}
                  options={[
                    ['none', 'None'],
                    ['narrow', 'Narrow'],
                    ['normal', 'Normal'],
                  ]}
                />
                {someDocs && (
                  <Segments
                    label="Scale"
                    value={out.setup.scale}
                    onPick={(scale) => setup({ scale })}
                    options={[
                      ['fit', 'Fit to page'],
                      ['actual', 'Actual size'],
                    ]}
                  />
                )}
              </>
            )}
            <Segments
              label="Colour"
              value={plan.grey ? 'grey' : 'colour'}
              onPick={(v) => onPlan({ grey: v === 'grey' })}
              options={[
                ['colour', 'Colour'],
                ['grey', 'Greyscale'],
              ]}
            />
            {pdf && (
              <div>
                <Tick label={`Lock the ${out.formats.filter((f) => f === 'pdf').length > 1 ? 'PDFs' : 'PDF'} with a password`} on={plan.lock} onTick={(lock) => onPlan({ lock, password: '' })} />
                {plan.lock && <PasswordField password={plan.password} onPassword={(password) => onPlan({ password })} photosToo={out.formats.some((f) => f !== 'pdf')} />}
              </div>
            )}
            {!oneFile && <Tick label="Keep the original names" on={plan.keepNames} onTick={(keepNames) => onPlan({ keepNames })} />}
            {folder && <Tick label="Save into a folder I pick" on={plan.toFolder} onTick={(toFolder) => onPlan({ toFolder })} />}
          </div>
        )}
      </div>
      <p className="text-[13px] leading-relaxed text-ink-2" data-testid="export-tradeoffs">
        {out.included.some((f) => f.convertedFrom === 'word') && <span data-testid="export-format-note">Word files come back as PDFs. </span>}
        {pdf && `Every page becomes a picture, so there's no text to copy or search, and no digital signature${out.password === undefined ? ' or password' : ''}. `}
        {out.formats.some((f) => f !== 'pdf') && 'A photo comes back as a photo. Its location, camera details and date are left out.'}
      </p>
    </div>
  );
}

/** The sizes a photo can be saved in, leaving out any that wouldn't make it smaller. */
function photoSizes(out: Outcome, single: BatchFile | null): Option<PhotoSize>[] {
  const photos = out.included.filter((_, i) => out.formats[i] && out.formats[i] !== 'pdf');
  if (out.asPages || photos.length === 0) return [];
  const longest = Math.max(...photos.map((f) => Math.max(f.pixels?.width ?? Infinity, f.pixels?.height ?? Infinity)));
  const turned = single && [90, 270].includes(shownPages(single)[0]?.rotation ?? 0);
  return PHOTO_OPTIONS.filter((o) => o.value === 'full' || PHOTO_LONGEST[o.value] < longest).map((o) => {
    if (!single?.pixels) return o.value === 'full' ? o : { ...o, detail: `Up to ${PHOTO_LONGEST[o.value].toLocaleString('en')}` };
    const { width, height } = photoPixels(single.pixels, PHOTO_LONGEST[o.value]);
    return { ...o, detail: pixels(turned ? { width: height, height: width } : { width, height }) };
  });
}

/** The exact numbers: what this quality makes of the page. */
function QualityHint({ quality, setup: { paper, custom } }: { quality: ExportQuality; setup: PageSetup }) {
  const size = paper === 'custom' ? custom : PAPERS[paper === 'same' ? 'a4' : paper];
  const page = paper === 'custom' ? 'This page' : paper === 'same' ? 'An A4 page' : `${PAPERS[paper].name.startsWith('A') ? 'An' : 'A'} ${PAPERS[paper].name} page`;
  const scale = exportScale(size.width, size.height, QUALITY_DPI[quality]);
  const dpi = Math.round(scale * 72);
  return (
    <>
      {dpi} DPI{dpi < QUALITY_DPI[quality] && ' at most'}. {page} is {pixels({ width: Math.round(size.width * scale), height: Math.round(size.height * scale) })} pixels.
    </>
  );
}

function UnitSwitch({ unit, onUnit }: { unit: Unit; onUnit: (unit: Unit) => void }) {
  const name = useId();
  return (
    <fieldset className="flex items-center justify-between text-[13px] text-ink-2">
      <legend className="sr-only">Show sizes in</legend>
      <span aria-hidden>Show sizes in</span>
      <span className="flex gap-0.5 rounded bg-shade p-0.5">
        {(['mm', 'in'] as const).map((u) => (
          <label
            key={u}
            className="relative flex h-7 cursor-pointer items-center rounded-[3px] px-2.5 font-medium has-checked:bg-paper has-checked:text-ink has-checked:shadow-sm has-focus-visible:outline-2 has-focus-visible:outline-link"
          >
            <input type="radio" name={name} checked={unit === u} onChange={() => onUnit(u)} className="absolute inset-0 size-full cursor-pointer appearance-none outline-none" />
            {u === 'mm' ? 'mm' : 'inches'}
          </label>
        ))}
      </span>
    </fieldset>
  );
}

const small = `${field} text-center text-ink tabular-nums`;
const problem = 'mt-1.5 block text-[13px] font-semibold text-error';

function CustomSize({ plan, onPlan, bad }: { plan: ExportPlan; onPlan: (change: Partial<ExportPlan>) => void; bad: boolean }) {
  const [width, height] = customText(plan);
  const [least, most] = CUSTOM_LIMITS[plan.unit];
  const id = useId();
  const input = (label: string, value: string, set: (v: string) => void) => (
    <input type="text" inputMode="decimal" aria-label={label} aria-invalid={bad} aria-describedby={bad ? id : undefined} value={value} onChange={(e) => set(e.target.value)} autoComplete="off" className={small} />
  );
  return (
    <div className="fade-in">
      <div className="mt-2 flex items-center gap-2 text-[14px] text-ink-2">
        {input('Width', width, (w) => onPlan({ custom: [w, height] }))}
        <span aria-hidden>×</span>
        {input('Height', height, (h) => onPlan({ custom: [width, h] }))}
        <span className="shrink-0">{plan.unit}</span>
      </div>
      {bad && (
        <span id={id} role="alert" className={problem}>
          Each side can be {least} to {most.toLocaleString('en')} {plan.unit}.
        </span>
      )}
    </div>
  );
}

function RangeField({ range, last, bad, onRange }: { range: string; last: number; bad: boolean; onRange: (range: string) => void }) {
  const id = useId();
  const wrong = bad && range.trim() !== '';
  const example = last >= 5 ? '1-3, 5' : last > 2 ? `1, ${last}` : '2';
  return (
    <div className="fade-in">
      <input
        type="text"
        aria-label="Which pages"
        aria-invalid={wrong}
        aria-describedby={id}
        value={range}
        onChange={(e) => onRange(e.target.value)}
        autoComplete="off"
        className={`${field} mt-2 block tabular-nums`}
      />
      <span id={id} className={wrong ? problem : 'mt-1.5 block text-[13px] text-ink-2'}>
        {wrong ? `This document has ${last} pages. Try ${example}.` : `For example ${example}`}
      </span>
    </div>
  );
}

function PasswordField({ password, onPassword, photosToo }: { password: string; onPassword: (password: string) => void; photosToo: boolean }) {
  const [shown, setShown] = useState(false);
  const id = useId();
  return (
    <div className="fade-in">
      <div className="relative mt-2">
        <input
          type={shown ? 'text' : 'password'}
          aria-label="Password for the PDF"
          aria-describedby={id}
          value={password}
          onChange={(e) => onPassword(e.target.value)}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          className={`${field} block pr-16`}
        />
        <button type="button" aria-label={shown ? 'Hide the password' : 'Show the password'} onClick={() => setShown((s) => !s)} className="absolute inset-y-0 right-0 px-3 text-[13px] font-semibold text-ink-2 hover:text-ink">
          {shown ? 'Hide' : 'Show'}
        </button>
      </div>
      <span id={id} className="mt-1.5 block text-[13px] text-ink-2">
        Longer is harder to guess. Without it, nobody can open the file, not even you.{photosToo && " Photos that stay photos can't be locked."}
      </span>
    </div>
  );
}

function NameField({ name, onName }: { name: string; onName: (name: string) => void }) {
  const [text, setText] = useState(name);
  const bad = nameLooksPrivate(text);
  return (
    <label className="block">
      <span className={fieldLabel}>File name</span>
      <input
        type="text"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          onName(e.target.value);
        }}
        spellCheck={false}
        autoComplete="off"
        className={`${field} block`}
      />
      {bad && <span className="mt-1.5 block text-[13px] font-semibold text-error">This name seems to contain a private detail. Change it before you share.</span>}
    </label>
  );
}

const Tick = ({ label, on, onTick }: { label: string; on: boolean; onTick: (on: boolean) => void }) => (
  <label className="flex cursor-pointer items-center gap-2.5 text-[14px]">
    <input type="checkbox" checked={on} onChange={(e) => onTick(e.target.checked)} className="size-4 accent-ink" />
    {label}
  </label>
);

/** Everything worth knowing before exporting, in one place, or nothing at all. */
function Notice({ batch, files, out, onCheck }: Pick<SettingsProps, 'batch' | 'files' | 'out' | 'onCheck'>) {
  const { bare, undecided, unseen, stuck, included, unread } = out;
  const several = files.length > 1;
  const pending = undecided.reduce((n, f) => n + batch.toReview(f).length, 0);
  const lines: string[] = [];
  const checking = included.filter((f) => f.info && !f.reading.finished).length;
  if (checking) lines.push(several ? `Still checking ${count(checking, 'file')} for private details.` : 'Still checking for private details.');
  if (unseen.length) lines.push(`You haven't looked at ${count(unseen.length, 'file')} since boxes were added.`);
  if (pending) lines.push(`${count(pending, 'suggestion')}${several ? ` in ${count(undecided.length, 'file')}` : ''} not reviewed. ${pending === 1 ? "It won't" : "They won't"} be hidden.`);
  if (unread.length)
    lines.push(
      several
        ? `Some writing in ${count(unread.length, 'file')} couldn't be read. Please look for private details there yourself.`
        : `Some writing on page ${unread[0].page + 1} couldn't be read. Please look for private details there yourself.`,
    );
  if (bare.length) lines.push(bare.length === included.length ? 'Nothing is blacked out yet.' : `Nothing is blacked out in ${count(bare.length, 'file')}.`);
  const first = unseen[0] ?? undecided[0] ?? unread[0]?.file ?? bare[0];
  const page = first && (batch.toReview(first)[0]?.page ?? unread.find((u) => u.file === first)?.page ?? 0);
  if (lines.length === 0 && stuck.length === 0) return null;
  return (
    <div className={`${notice.warn} space-y-1`} data-testid="export-notice">
      {lines.map((l) => (
        <p key={l}>{l}</p>
      ))}
      {stuck.length > 0 && (
        <p>
          Left out, because {stuck.length === 1 ? "it won't" : "they won't"} open: {stuck.map((f) => f.name).join(', ')}
        </p>
      )}
      {first && (
        <button type="button" onClick={() => onCheck(first.id, page)} className={link}>
          Check now
        </button>
      )}
    </div>
  );
}

/** A sheet of paper over the desk. On phones it leaves a strip of the page above it, to tap to get back. */
function Shell({ title, small = false, passed = false, onClose, children }: { title: string; small?: boolean; passed?: boolean; onClose?: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const start = useRef<HTMLDivElement>(null);
  useFocusTrap(box, { onEscape: onClose, initial: start });
  return (
    <div
      className={`fade-in fixed inset-0 z-40 flex items-end justify-center bg-night/80 sm:items-center sm:p-4 ${BEHIND}`}
      role="presentation"
      data-testid="export-screen"
      // Phones: a tap outside closes it, like every other window. The choices made so far are kept.
      onClick={(e) => e.target === e.currentTarget && window.innerWidth < 1024 && onClose?.()}
    >
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-title"
        className={`sheet-in flex w-full flex-col border-t-[6px] bg-paper shadow-[0_24px_60px_rgb(0_0_0/0.5)] ${passed ? 'border-teal' : 'border-manila'} ${small ? 'max-h-[94dvh] max-w-md overflow-y-auto' : 'max-w-5xl max-sm:h-[calc(100dvh-3.5rem)] sm:h-[min(760px,94dvh)] short:w-[calc(100%-6rem)]'}`}
      >
        <div ref={start} tabIndex={-1} className={`flex shrink-0 items-center justify-between gap-3 px-5 outline-none md:px-6 ${small ? 'pt-5 pb-2' : 'h-15 border-b border-rule'}`}>
          <h2 id="export-title" className="text-[22px] leading-tight font-bold tracking-[-0.012em]">
            {title}
          </h2>
          {passed && <span className="stamp stamp-in shrink-0 text-[14px] !text-teal">Passed</span>}
          {onClose && !passed && (
            <button type="button" onClick={onClose} aria-label="Close" className={`${btn.icon} -mr-2`}>
              <Icon name="close" className="size-5" />
            </button>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}
