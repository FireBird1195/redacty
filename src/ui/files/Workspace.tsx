/**
 * Everything after files are picked: sorts out photos and very long lists,
 * then keeps one or many files on the desk. The previews are on the left, the
 * file being worked on is in the middle, and moving between files never leaves
 * this screen.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Batch, isLocked } from '../../batch/Batch';
import { allPhotos } from '../../batch/openSource';
import type { BatchFile } from '../../batch/types';
import { outputNames } from '../../export/outputName';
import { isOpeningExternalApp } from '../../lib/leaveGuard';
import { MAX_FILES } from '../../lib/limits';
import { rememberEnabled } from '../../state/rememberBoxes';
import { Wordmark } from '../brand/Wordmark';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FOLDED, PanelToggle } from '../components/PanelBar';
import { Viewer } from '../components/Viewer';
import { Icon } from '../Icon';
import { btn } from '../kit';
import { CombinePhotos } from './CombinePhotos';
import { DownloadAll } from './DownloadAll';
import { DownloadMenu } from './DownloadMenu';
import { FileArrows } from './FileArrows';
import { BlankPage, FilePreviews } from './FilePreviews';
import { LayoutsButton, type LayoutsView } from './LayoutsButton';
import { Opening } from './Opening';
import { PhotoChoice, ProblemPopup, RedactAllChoice, TooManyFiles, UnlockPopup } from './popups';
import { photoItems } from './photoItems';
import { SweepNote } from './SweepNote';

export const ACCEPT =
  'application/pdf,.pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.docx,image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif';

interface Props {
  files: File[];
  onClose: () => void;
  onFiles: (files: File[]) => void;
  onPrivacy: () => void;
  /** One file that won't open: another can be dropped on the window. */
  onStuck: (stuck: boolean) => void;
}

export function Workspace({ files, onClose, onFiles, onPrivacy, onStuck }: Props) {
  const [sources, setSources] = useState<File[][] | null>(() => (files.length === 1 ? [files] : null));
  const [ask, setAsk] = useState<'photos' | 'many' | null>(null);

  useEffect(() => {
    if (files.length === 1) return;
    let live = true;
    void allPhotos(files).then((photos) => {
      if (!live) return;
      if (photos) setAsk('photos');
      else if (files.length > MAX_FILES) setAsk('many');
      else setSources(files.map((f) => [f]));
    });
    return () => {
      live = false;
    };
  }, [files]);

  const separate = () => setSources(files.slice(0, MAX_FILES).map((f) => [f]));
  if (sources) return <Desk sources={sources} onClose={onClose} onFiles={onFiles} onPrivacy={onPrivacy} onStuck={onStuck} />;
  return (
    <div className="on-dark flex-1 bg-night">
      {ask === 'photos' && <PhotoChoice count={files.length} onOne={() => setSources([files])} onSeparate={separate} onClose={onClose} />}
      {ask === 'many' && <TooManyFiles count={files.length} onFirst={separate} onClose={onClose} />}
    </div>
  );
}

const hasWork = (f: BatchFile) =>
  f.redactions.present.boxes.length > 0 || Object.values(f.redactions.present.pages).some((p) => p.turn !== 0 || p.removed);

function Desk({ sources, onClose, onFiles, onPrivacy, onStuck }: Omit<Props, 'files'> & { sources: File[][] }) {
  const [batch] = useState(() => new Batch(sources));
  useEffect(() => {
    batch.start();
    return () => batch.stop();
  }, [batch]);
  const state = useSyncExternalStore(batch.subscribe, batch.get);
  const { files, currentId, doc, sweep } = state;
  const file = files.find((f) => f.id === currentId)!;
  const at = files.indexOf(file);
  const several = files.length > 1;

  const [remember, setRemember] = useState(() => rememberEnabled());
  const [panelOpen, setPanelOpen] = useState(() => window.innerWidth >= 1024);
  // Slides out only when the person opens it, not when the files first open.
  const [usedPanel, setUsedPanel] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(() => window.innerWidth >= 1024);
  const [rowOpen, setRowOpen] = useState(false);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [asking, setAsking] = useState(false);
  const [justThisOne, setJustThisOne] = useState(false);
  const [layouts, setLayouts] = useState<LayoutsView>('closed');
  const [downloading, setDownloading] = useState<'files' | 'folder' | null>(null);
  const [combining, setCombining] = useState(false);
  const [busy, setBusy] = useState(false);
  const [closing, setClosing] = useState(false);
  const [sweepSeen, setSweepSeen] = useState(0);
  const [leftOver, setLeftOver] = useState(0);
  const pressed = useRef<1 | -1 | null>(null);
  const more = useRef<HTMLInputElement>(null);

  const stuck = !several && !!file.problem && !isLocked(file);
  useEffect(() => {
    onStuck(stuck);
    return () => onStuck(false);
  }, [stuck, onStuck]);

  // ── Moving between files ──
  const go = useCallback((id: string) => batch.go(id), [batch]);
  const step = useCallback(
    (by: 1 | -1) => {
      const to = batch.neighbour(by);
      if (to) go(to.id);
    },
    [batch, go],
  );
  useEffect(() => {
    if (!several || busy) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.defaultPrevented) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest?.('input, textarea, select, [contenteditable=true], [data-box-id]')) return;
      if (batch.current.redactions.selectedId) return; // the arrows move the box
      if (document.querySelector('[aria-modal=true], [role=menu], [data-testid=download-all]')) return;
      // Zoomed in: the arrows scroll the page sideways, as they always do.
      const page = document.querySelector('[data-testid=page-scroller]');
      if (page && page.scrollWidth > page.clientWidth + 1) return;
      e.preventDefault();
      pressed.current = null;
      step(e.key === 'ArrowRight' ? 1 : -1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [several, busy, batch, step]);

  // ── The Saved Layouts note: once, after the first file is redacted ──
  const noteShown = useRef(false);
  const { layoutReady } = state;
  useEffect(() => {
    if (!layoutReady || noteShown.current || state.savedLayouts.length > 0 || downloading || rowOpen || !doc) return;
    // Not over the finished screen, and after the black bars have crossed the previews.
    const show = () => {
      if (document.querySelector('[aria-modal=true]')) return;
      window.clearInterval(timer);
      noteShown.current = true;
      setLayouts('note');
    };
    // Phones have room for one note at a time, so what "Redact all" did is read first.
    const timer = window.setInterval(show, sweep && window.innerWidth < 1024 ? 5000 : 1200);
    return () => window.clearInterval(timer);
  }, [layoutReady, state.savedLayouts.length, downloading, rowOpen, sweep, doc]);

  // ── Redact all ──
  const others = files.filter((f) => f !== file && (!f.problem || isLocked(f)));
  // Only worth asking while some of the others are still untouched.
  const untouched = others.some((f) => f.redactions.present.boxes.length === 0);
  function redactAll() {
    if (several && untouched && !justThisOne) return setAsking(true);
    batch.accept(currentId, batch.pending(file));
    batch.finishCurrent();
  }
  function redactEveryFile() {
    setAsking(false);
    batch.redactAllFiles();
  }

  // ── Leaving ──
  const unsaved = files.filter((f) => hasWork(f) && !(several && f.saved));
  const mustAsk = unsaved.length > 0 && !remember;
  const requestClose = (saved = false) => {
    if (mustAsk && !(saved && !several)) setClosing(true);
    else onClose();
  };
  useEffect(() => {
    if (!mustAsk) return;
    const warn = (e: BeforeUnloadEvent) => {
      if (!isOpeningExternalApp()) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [mustAsk]);

  const names = outputNames(files);
  const photos = photoItems(batch, files);
  const combine = () => {
    setRowOpen(false);
    setCombining(true);
  };
  const next = files[at + 1];
  const arrows = several && !busy && <FileArrows key={currentId + (doc ? doc.info.id : '')} hasPrevious={at > 0} hasNext={at < files.length - 1} onGo={step} pressedRef={pressed} />;
  const pill = several && (
    <button
      type="button"
      aria-expanded={rowOpen}
      onClick={() => setRowOpen((o) => !o)}
      data-testid="files-pill"
      className={`inline-flex h-8 items-center gap-1.5 rounded-full bg-gold px-3 text-[14px] font-semibold text-case-ink tabular-nums ${doc && doc.info.pageCount > 1 ? '' : 'mx-auto'}`}
    >
      <Icon name="file" className="size-4" />
      File {at + 1} of {files.length}
      <Icon name={rowOpen ? 'chevronDown' : 'chevronUp'} className="size-4" />
    </button>
  );
  const previews = (row: boolean) => (
    <FilePreviews batch={batch} state={state} onGo={(id) => {
        setRowOpen(false);
        go(id);
      }} slotRef={setSlot} onRedactAll={redactEveryFile} onUndoAll={() => batch.undoAllFiles()} onCombine={photos.length > 1 ? combine : undefined} row={row} />
  );
  const boxCount = file.redactions.present.boxes.length;

  return (
    <div className="flex min-h-0 flex-1 bg-desk">
      {several && (
        <aside
          aria-label="Files"
          data-testid="files-panel"
          inert={busy}
          className={`hidden shrink-0 flex-col border-r border-manila-edge bg-paper ed:flex ${panelOpen ? 'ed:w-[184px] xl:w-[212px]' : FOLDED}`}
        >
          <div className="ed-dark flex h-13 shrink-0 items-center gap-1.5 border-b border-black/40 bg-night px-1">
            <PanelToggle
              side="left"
              name="Files"
              open={panelOpen}
              onToggle={() => {
                setPanelOpen((o) => !o);
                setUsedPanel(true);
              }}
              controls="files-list"
            />
            {panelOpen && (
              <>
                <button type="button" onClick={() => requestClose()} aria-label="Redacty home page" className="shrink-0 rounded-sm bg-cream px-2 py-0.5 text-case-ink">
                  <Wordmark />
                </button>
                <span className="ml-auto hidden pr-2 text-[13px] whitespace-nowrap text-chalk-dim tabular-nums xl:inline">{files.length} files</span>
              </>
            )}
          </div>
          {/* Folded: the tool strip's colour carries on to the edge. */}
          {!panelOpen && <div aria-hidden className="h-12 shrink-0 border-b border-manila-edge bg-manila" />}
          <div id="files-list" className={panelOpen ? `flex min-h-0 flex-1 flex-col ${usedPanel ? 'from-left' : ''}` : 'hidden'}>
            {panelOpen && previews(false)}
          </div>
        </aside>
      )}
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        {several && (
          <p className="sr-only" role="status">
            File {at + 1} of {files.length}: {file.name}
          </p>
        )}
        {doc ? (
          <Viewer
            key={doc.info.id}
            batch={batch}
            file={file}
            doc={doc}
            remember={remember}
            onRemember={setRemember}
            onClose={requestClose}
            onPrivacy={onPrivacy}
            onRedactAll={redactAll}
            reveal={state.unlocked}
            layouts={<LayoutsButton batch={batch} state={state} view={layouts} onView={setLayouts} />}
            reviewOpen={reviewOpen}
            onReviewOpen={setReviewOpen}
            files={
              several
                ? {
                    open: panelOpen,
                    slot,
                    stage: (
                      <>
                        {arrows}
                        {sweep && sweepSeen !== sweep.at && <SweepNote batch={batch} state={state} giveWay={layouts !== 'closed'} onUndo={() => batch.undoAllFiles()} onClose={() => setSweepSeen(sweep.at)} />}
                      </>
                    ),
                    pill,
                    download: (thisFile) => (
                      <DownloadMenu files={files} thisName={names[at]} onThis={thisFile} onAll={() => setDownloading('files')} onFolder={() => setDownloading('folder')} photos={photos.length} onCombine={combine} />
                    ),
                    outputName: names[at],
                    next: next ? { label: 'Next file', onNext: () => go(next.id) } : { label: 'Download all files', onNext: () => setDownloading('files') },
                  }
                : undefined
            }
          />
        ) : (
          <Placeholder file={file} panelOpen={several && panelOpen} onClose={() => requestClose()} footer={pill}>
            {arrows}
          </Placeholder>
        )}
        {isLocked(file) && !doc && (
          <UnlockPopup
            key={currentId}
            fileName={file.name}
            wrongTries={file.wrongTries}
            several={several}
            onSubmit={(p) => batch.unlock(p)}
            onSkip={() => (several ? go((next ?? files[0]).id) : onClose())}
          />
        )}
        {file.problem && !isLocked(file) && (
          <ProblemPopup
            key={currentId}
            kind={file.problem}
            fileName={file.name}
            onNext={several ? () => go((next ?? files[0]).id) : undefined}
            onRemove={() => batch.remove(currentId)}
            onChoose={() => more.current?.click()}
          />
        )}
        {downloading && (
          <DownloadAll
            batch={batch}
            state={state}
            toFolder={downloading === 'folder'}
            onBusy={setBusy}
            onClose={() => setDownloading(null)}
            onCheck={(id) => {
              setDownloading(null);
              go(id);
            }}
            onSaveLayout={
              state.savedLayouts.length === 0 && state.learned.length > 0
                ? () => {
                    noteShown.current = true;
                    setDownloading(null);
                    setLayouts('name');
                  }
                : undefined
            }
            onMore={() => more.current?.click()}
          />
        )}
        {combining && (
          <CombinePhotos
            photos={photos}
            onClose={() => setCombining(false)}
            onCheck={(id) => {
              setCombining(false);
              go(id);
            }}
            onSaved={(ids) => {
              ids.forEach((id) => batch.markSaved(id));
              batch.finishCurrent();
            }}
            onHome={(saved) => {
              if (!saved) setCombining(false);
              requestClose(saved);
            }}
          />
        )}
        {leftOver > 0 && (
          <p role="alert" className="absolute inset-x-4 top-28 z-30 mx-auto flex max-w-md items-center gap-3 bg-sticky p-3 text-sm text-case-ink shadow-[0_6px_16px_rgb(0_0_0/0.35)]">
            <span className="flex-1">
              Redacty holds up to {MAX_FILES} files, so {leftOver} {leftOver === 1 ? "wasn't" : "weren't"} added.
            </span>
            <button type="button" onClick={() => setLeftOver(0)} aria-label="Dismiss" className={`${btn.icon} size-8`}>
              <Icon name="cross" className="size-4" />
            </button>
          </p>
        )}
      </div>

      {several && rowOpen && (
        <div className="fixed inset-0 z-30 flex flex-col justify-end ed:hidden">
          <button type="button" aria-label="Close files" onClick={() => setRowOpen(false)} className="min-h-0 flex-1 bg-night/50" />
          <section aria-label="Files" data-testid="files-row" className="slide-up flex flex-col bg-paper pb-[env(safe-area-inset-bottom)] shadow-[0_-12px_32px_rgb(0_0_0/0.4)]">
            {previews(true)}
          </section>
        </div>
      )}
      {asking && (
        <RedactAllChoice
          count={others.length + 1}
          onAll={redactEveryFile}
          onOne={() => {
            setAsking(false);
            setJustThisOne(true);
            batch.accept(currentId, batch.pending(file));
            batch.finishCurrent();
          }}
          onClose={() => setAsking(false)}
        />
      )}
      {closing && (
        <ConfirmDialog
          title={several ? `Close all ${files.length} files?` : 'Close without exporting?'}
          body={
            several
              ? `${unsaved.length} ${unsaved.length === 1 ? "has work you haven't" : "have work you haven't"} downloaded, and it will be lost. Nothing has been saved or uploaded.`
              : `Your ${boxCount === 1 ? 'box' : `${boxCount} boxes`} and page changes will be lost. Nothing has been saved or uploaded.`
          }
          confirmLabel="Discard and close"
          onCancel={() => setClosing(false)}
          onConfirm={onClose}
        />
      )}
      <input
        ref={more}
        type="file"
        multiple
        accept={ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        data-testid="more-files"
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (picked.length === 0) return;
          if (stuck) return onFiles(picked);
          const last = files[files.length - 1].id;
          setLeftOver(batch.add(picked.map((f) => [f])));
          setDownloading(null);
          const first = batch.get().files[batch.get().files.findIndex((f) => f.id === last) + 1];
          if (first) go(first.id);
        }}
      />
    </div>
  );
}

/**
 * What stands in for the editor while a file opens, or when it can't. The bars
 * are the editor's own, so only the page changes. A locked file can't be
 * drawn, so a made-up page is blurred in its place.
 */
function Placeholder({ file, panelOpen, onClose, footer, children }: { file: BatchFile; panelOpen: boolean; onClose: () => void; footer: ReactNode; children: ReactNode }) {
  // A file that opens in a blink shouldn't flash a message.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setSlow(true), 250);
    return () => window.clearTimeout(t);
  }, []);
  const opening = !file.problem;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="ed-dark flex h-13 shrink-0 items-center gap-2 border-b border-black/40 bg-night px-3">
        {!panelOpen && (
          <button type="button" onClick={onClose} aria-label="Redacty home page" className="hidden shrink-0 rounded-sm bg-cream px-2 py-0.5 text-case-ink lg:block">
            <Wordmark />
          </button>
        )}
        <p className="min-w-0 flex-1 truncate pl-1 font-mono text-[14px]">{file.name}</p>
        <button type="button" onClick={onClose} aria-label="Close" className={`${btn.icon} shrink-0`}>
          <Icon name="close" className="size-5" />
        </button>
      </div>
      <div aria-hidden className="h-12 shrink-0 border-b border-manila-edge bg-manila max-ed:hidden" />
      <div className="relative flex min-h-0 flex-1 items-start justify-center overflow-hidden bg-desk px-4 pt-12 ed:px-18">
        <div
          aria-hidden
          className={`relative w-full max-w-[880px] overflow-hidden bg-white shadow-[0_14px_32px_rgb(0_0_0/0.4)] ${opening ? '' : 'blur-md'}`}
          style={{ aspectRatio: file.preview?.aspect ?? 0.707 }}
        >
          {file.preview ? <img src={file.preview.url} alt="" className="size-full" /> : <BlankPage big />}
        </div>
        {opening && slow && !file.preview && (
          <div className="fade-in absolute inset-x-4 top-[18%] mx-auto max-w-xl bg-cream px-6 py-8 text-case-ink shadow-[0_20px_40px_rgb(0_0_0/0.35)] sm:px-10">
            <Opening fileName={file.name} />
          </div>
        )}
        {children}
      </div>
      {footer && <div className="ed-dark flex h-11 shrink-0 items-center border-t border-black/40 bg-night px-1 ed:hidden">{footer}</div>}
    </div>
  );
}
