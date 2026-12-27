/**
 * Everything after files are picked: keeps one or many files on the desk, and
 * takes more at any time. The previews are on the left, the
 * file being worked on is in the middle, and moving between files never leaves
 * this screen.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { Batch, isLocked } from '../../batch/Batch';
import type { BatchFile } from '../../batch/types';
import { isOpeningExternalApp } from '../../lib/leaveGuard';
import { MAX_FILES } from '../../lib/limits';
import { rememberEnabled } from '../../state/rememberBoxes';
import { Wordmark } from '../brand/Wordmark';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FOLDED, PanelToggle } from '../components/PanelBar';
import { Viewer } from '../components/Viewer';
import { Icon } from '../Icon';
import { btn } from '../kit';
import { useWindowFileDrop } from '../home/useWindowFileDrop';
import { DropOverlay } from '../components/DropOverlay';
import { ExportScreen } from './ExportScreen';
import { FRESH_PLAN, type ExportPlan } from './exportPlan';
import { FileArrows } from './FileArrows';
import { FileList } from './FileList';
import { FileStrip, NextFile } from './FileStrip';
import { BlankPage, FilePreviews } from './FilePreviews';
import { LayoutsButton, type LayoutsView } from './LayoutsButton';
import { Opening } from './Opening';
import { ProblemPopup, RedactAllChoice, SpotsChoice, TooManyFiles, UnlockPopup } from './popups';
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

export function Workspace({ files, ...rest }: Props) {
  const [some, setSome] = useState(files.length <= MAX_FILES);
  if (some) return <Desk sources={files.slice(0, MAX_FILES)} {...rest} />;
  return (
    <div className="on-dark flex-1 bg-night">
      <TooManyFiles count={files.length} onFirst={() => setSome(true)} onClose={rest.onClose} />
    </div>
  );
}

const hasWork = (f: BatchFile) =>
  f.redactions.present.boxes.length > 0 || Object.values(f.redactions.present.pages).some((p) => p.turn !== 0 || p.removed);

function Desk({ sources, onClose, onFiles, onPrivacy, onStuck }: Omit<Props, 'files'> & { sources: File[] }) {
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
  const [choosing, setChoosing] = useState<ReturnType<Batch['chosenHere']>>(null);
  const [justThisOne, setJustThisOne] = useState(false);
  const [layouts, setLayouts] = useState<LayoutsView>('closed');
  const [exporting, setExporting] = useState(false);
  const [plan, setPlan] = useState<ExportPlan>(FRESH_PLAN);
  /** Go and look at this page before exporting. */
  const [check, setCheck] = useState<{ id: string; page: number } | null>(null);
  const [closing, setClosing] = useState(false);
  const [sweepSeen, setSweepSeen] = useState(0);
  const [added, setAdded] = useState<{ count: number; left: number } | null>(null);
  const pressed = useRef<1 | -1 | null>(null);
  const more = useRef<HTMLInputElement>(null);
  /** Picking more after everything is done: go to the first new one. */
  const goToNew = useRef(false);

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
    if (!several) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.defaultPrevented) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest?.('input, textarea, select, [contenteditable=true], [data-box-id]')) return;
      if (batch.current.redactions.selectedId) return; // the arrows move the box
      if (document.querySelector('[aria-modal=true], [role=menu]')) return;
      // Zoomed in: the arrows scroll the page sideways, as they always do.
      const page = document.querySelector('[data-testid=page-scroller]');
      if (page && page.scrollWidth > page.clientWidth + 1) return;
      e.preventDefault();
      pressed.current = null;
      step(e.key === 'ArrowRight' ? 1 : -1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [several, batch, step]);

  // ── The Saved Layouts note: once, after the first file is redacted ──
  const noteShown = useRef(false);
  const { layoutReady } = state;
  useEffect(() => {
    if (!layoutReady || noteShown.current || state.savedLayouts.length > 0 || exporting || rowOpen || !doc) return;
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
  }, [layoutReady, state.savedLayouts.length, exporting, rowOpen, sweep, doc]);

  // ── Redact all ──
  const others = files.filter((f) => f !== file && (!f.problem || isLocked(f)));
  // Only worth asking while some of the others are still untouched.
  const untouched = others.some((f) => f.redactions.present.boxes.length === 0);
  function redactAll() {
    if (several && untouched && !justThisOne) return setAsking(true);
    batch.accept(currentId, batch.pending(file));
    batch.finishCurrent();
  }
  function redactEveryFile(onlyChosen = false) {
    setAsking(false);
    setChoosing(null);
    batch.redactAllFiles({ onlyChosen });
  }
  /** From the files panel: some suggestions here are still open, so ask if they are meant too. */
  function askOrRedactEveryFile() {
    const chosen = batch.chosenHere();
    if (!chosen) return redactEveryFile();
    setRowOpen(false);
    setChoosing(chosen);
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

  // ── Adding files ──
  const choose = (andGo = false) => {
    goToNew.current = andGo;
    more.current?.click();
  };
  function add(picked: File[]) {
    if (picked.length === 0) return;
    if (stuck) return onFiles(picked);
    const last = files[files.length - 1].id;
    const left = batch.add(picked);
    setAdded({ count: picked.length - left, left });
    if (!goToNew.current) return;
    goToNew.current = false;
    setExporting(false);
    const now = batch.get().files;
    const first = now[now.findIndex((f) => f.id === last) + 1];
    if (first) go(first.id);
  }
  const dragging = useWindowFileDrop(add, !stuck);
  useEffect(() => {
    // Files that didn't fit are worth reading about, so that stays until it's closed.
    if (!added || added.left) return;
    const t = window.setTimeout(() => setAdded(null), 4000);
    return () => window.clearTimeout(t);
  }, [added]);

  const next = files[at + 1];
  const arrows = several && <FileArrows key={currentId + (doc ? doc.info.id : '')} hasPrevious={at > 0} hasNext={at < files.length - 1} onGo={step} pressedRef={pressed} />;
  // Which side the open file came from, so its page can come in from there.
  const [came, setCame] = useState({ at, from: 0 });
  if (came.at !== at) {
    setCame({ at, from: Math.sign(at - came.at) });
    // About the file that was left: it has been read, or doesn't apply here.
    if (layouts === 'saved') setLayouts('closed');
  }
  const boxCount = file.redactions.present.boxes.length;

  return (
    <div className="flex min-h-0 flex-1 bg-desk">
      {several && (
        <aside
          aria-label="Files"
          data-testid="files-panel"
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
            {panelOpen && <FilePreviews batch={batch} state={state} onGo={go} slotRef={setSlot} onRedactAll={askOrRedactEveryFile} onUndoAll={() => batch.undoAllFiles()} onAdd={() => choose()} />}
          </div>
        </aside>
      )}
      <div className="group/desk relative flex bg-paper min-h-0 min-w-0 flex-1 flex-col">
        {several && (
          <p className="sr-only" role="status">
            File {at + 1} of {files.length}: {file.name}
          </p>
        )}
        {/* These sit side by side, so each needs a key of its own: with the same key, React leaves old ones on screen. */}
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
            onExport={() => setExporting(true)}
            onAdd={several ? undefined : () => choose()}
            check={check?.id === currentId ? check : null}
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
                    next: next && <NextFile batch={batch} f={next} of={files.length} onGo={go} />,
                  }
                : undefined
            }
          />
        ) : (
          <Placeholder key={`page-${currentId}`} file={file} from={came.from} panelOpen={several && panelOpen} onClose={() => requestClose()}>
            {arrows}
          </Placeholder>
        )}
        {several && <FileStrip batch={batch} state={state} onGo={go} listOpen={rowOpen} onList={() => setRowOpen(true)} />}
        {isLocked(file) && !doc && (
          <UnlockPopup
            key={`unlock-${currentId}`}
            fileName={file.name}
            wrongTries={file.wrongTries}
            several={several}
            onSubmit={(p) => batch.unlock(p)}
            onSkip={() => (several ? go((next ?? files[0]).id) : onClose())}
          />
        )}
        {file.problem && !isLocked(file) && (
          <ProblemPopup
            key={`problem-${currentId}`}
            kind={file.problem}
            fileName={file.name}
            onNext={several ? () => go((next ?? files[0]).id) : undefined}
            onRemove={() => batch.remove(currentId)}
            onChoose={() => choose()}
          />
        )}
        {exporting && (
          <ExportScreen
            batch={batch}
            state={state}
            plan={plan}
            onPlan={(change) => setPlan((p) => ({ ...p, ...change }))}
            onClose={() => setExporting(false)}
            onCheck={(id, page) => {
              setExporting(false);
              if (id !== currentId) {
                batch.keepView(id, { ...batch.viewOf(id), page });
                go(id);
              }
              setCheck({ id, page });
            }}
            onAdd={() => choose()}
            onMore={() => choose(true)}
            onSaveLayout={
              state.savedLayouts.length === 0 && state.learned.length > 0
                ? () => {
                    noteShown.current = true;
                    setExporting(false);
                    setLayouts('name');
                  }
                : undefined
            }
            onHome={(saved) => {
              if (!saved) setExporting(false);
              requestClose(saved);
            }}
            next={
              next && {
                label: 'Next file',
                onNext: () => {
                  setExporting(false);
                  go(next.id);
                },
              }
            }
          />
        )}
        {added && (
          <div role={added.left ? 'alert' : 'status'} data-testid="files-added" className="pointer-events-none fixed inset-x-4 bottom-32 z-50 flex justify-center ed:bottom-6">
            <p className="rise-in pointer-events-auto flex items-center gap-3 rounded-md bg-case-ink py-2.5 pr-3 pl-4 text-[14px] text-cream shadow-[0_8px_24px_rgb(0_0_0/0.4)]">
              <span>
                {added.count > 0 && `${added.count} ${added.count === 1 ? 'file' : 'files'} added. `}
                {added.left > 0 && `Redacty holds up to ${MAX_FILES}, so ${added.left} ${added.left === 1 ? "wasn't" : "weren't"} added.`}
              </span>
              <button type="button" onClick={() => setAdded(null)} aria-label="Dismiss" className="flex size-7 items-center justify-center rounded hover:bg-white/10">
                <Icon name="cross" className="size-4" />
              </button>
            </p>
          </div>
        )}
        {dragging && <DropOverlay title="Drop to add them here" line="They join the files you have open." />}
      </div>

      {several && rowOpen && (
        <FileList count={files.length} onAdd={() => choose()} onClose={() => setRowOpen(false)}>
          <FilePreviews
            batch={batch}
            state={state}
            onGo={(id) => {
              setRowOpen(false);
              go(id);
            }}
            onRedactAll={askOrRedactEveryFile}
            onUndoAll={() => batch.undoAllFiles()}
            row
          />
        </FileList>
      )}
      {asking && (
        <RedactAllChoice
          count={others.length + 1}
          onAll={() => redactEveryFile()}
          onOne={() => {
            setAsking(false);
            setJustThisOne(true);
            batch.accept(currentId, batch.pending(file));
            batch.finishCurrent();
          }}
          onClose={() => setAsking(false)}
        />
      )}
      {choosing && (
        <SpotsChoice {...choosing} files={others.length + 1} onChosen={() => redactEveryFile(true)} onEverything={() => redactEveryFile()} onClose={() => setChoosing(null)} />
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
          add(picked);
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
function Placeholder({ file, from, panelOpen, onClose, children }: { file: BatchFile; /** 1: from the right, -1: from the left. */ from: number; panelOpen: boolean; onClose: () => void; children: ReactNode }) {
  // A file that opens in a blink shouldn't flash a message.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setSlow(true), 250);
    return () => window.clearTimeout(t);
  }, []);
  const opening = !file.problem;
  return (
    <div className="flex min-h-0 flex-1 flex-col max-ed:contents">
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
          className={`relative w-full max-w-[880px] overflow-hidden bg-white shadow-[0_14px_32px_rgb(0_0_0/0.4)] ${opening ? '' : 'blur-md'} ${from ? 'arrive' : ''}`}
          style={{ aspectRatio: file.preview?.aspect ?? 0.707, '--from': from } as CSSProperties}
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
      {/* The tools' place is kept, so the files stay put under the finger while one opens. */}
      <div aria-hidden className="h-14 shrink-0 border-t border-manila-edge bg-manila max-ed:order-3 ed:hidden" />
    </div>
  );
}
