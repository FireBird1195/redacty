/**
 * Top of the app. Shows the home page until a file is opened, then the editor.
 * The editor and the PDF engine are lazy-loaded, so the home page stays small.
 * Document state (loading, password, error, ready) comes from useDocument.
 */
import { DropZone } from './ui/components/DropZone';
import { ErrorMessage } from './ui/components/ErrorMessage';
import { Wordmark } from './ui/brand/Wordmark';
import { Home, type InfoPage, type SampleKind } from './ui/home/Home';
import { InfoDoc } from './ui/home/InfoDoc';
import { useWindowFileDrop } from './ui/home/useWindowFileDrop';
import { PasswordPrompt } from './ui/components/PasswordPrompt';
import { BRAND } from './brand';
import { useDocument } from './state/useDocument';
import { PrivacyPage } from './ui/components/PrivacyPage';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';

// The editor (and the PDF engine it needs) loads only once a file is chosen.
const Viewer = lazy(() => import('./ui/components/Viewer').then((m) => ({ default: m.Viewer })));

/** Bundled with the app: an invented payslip, so people can try it before using a real document. */
const SAMPLES: Record<SampleKind, string> = { payslip: 'sample-payslip.pdf', statement: 'sample-bank-statement.pdf' };

export default function App() {
  const { state, openFile, submitPassword, reset } = useDocument();
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const openPrivacy = useCallback(() => setPrivacyOpen(true), []);
  const closePrivacy = useCallback(() => setPrivacyOpen(false), []);
  const [sampleError, setSampleError] = useState(false);
  const [info, setInfo] = useState<'policy' | 'licences' | null>(null);
  const closeInfo = useCallback(() => setInfo(null), []);
  const showInfo = useCallback((page: InfoPage) => (page === 'privacy' ? setPrivacyOpen(true) : setInfo(page)), []);

  async function openSample(kind: SampleKind) {
    setSampleError(false);
    try {
      // Fetched from this site only (the security policy allows nothing else).
      const name = SAMPLES[kind];
      const res = await fetch(`./sample/${name}`);
      if (!res.ok) throw new Error(String(res.status));
      openFile(new File([await res.blob()], name, { type: 'application/pdf' }));
    } catch {
      setSampleError(true);
    }
  }

  // The editor and the finished screen fill the window and scroll inside
  // their own panes. Lock the window itself while they're open, so nothing
  // (a hidden label, a long list, a scroll that runs past the last page) can
  // ever move it off the editor.
  const editorOpen = state.status === 'ready';
  useEffect(() => {
    document.documentElement.classList.toggle('editor-open', editorOpen);
    return () => document.documentElement.classList.remove('editor-open');
  }, [editorOpen]);

  const dragging = useWindowFileDrop(openFile, state.status !== 'ready' && state.status !== 'loading' && !privacyOpen && !info);

  return (
    // The editor fills the window; the other screens scroll as a normal page.
    <div className={editorOpen ? 'relative flex h-full flex-col overflow-clip' : 'flex min-h-full flex-col'}>
      {privacyOpen && <PrivacyPage onClose={closePrivacy} />}
      {info && <InfoDoc doc={info} onClose={closeInfo} />}
      {dragging && <DropOverlay />}
      {state.status === 'ready' ? (
        <main className="flex min-h-0 flex-1 flex-col">
          <Suspense
            fallback={
              <div className="on-dark flex flex-1 items-start justify-center bg-night px-5 pt-16 text-chalk">
                <div className="w-full max-w-xl bg-cream px-6 py-8 text-case-ink sm:px-10">
                  <Opening fileName={state.doc.info.fileName} />
                </div>
              </div>
            }
          >
            <Viewer key={state.doc.info.id} doc={state.doc} convertedFrom={state.convertedFrom} onClose={reset} onPrivacy={openPrivacy} />
          </Suspense>
        </main>
      ) : state.status === 'idle' ? (
        <div className="flex flex-1 flex-col">
          <Home onFile={openFile} onSample={openSample} sampleError={sampleError} onInfo={showInfo} />
        </div>
      ) : (
        <div className="on-dark flex-1 bg-night text-chalk">
          <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
            <button type="button" onClick={reset} aria-label={`${BRAND.name}, start over`} className="rounded-sm bg-cream px-2.5 py-1 text-case-ink">
              <Wordmark />
            </button>
            <button type="button" onClick={openPrivacy} className="rounded px-2.5 py-1.5 text-chalk-dim hover:text-chalk">
              How privacy works
            </button>
          </header>
          <main className="mx-auto max-w-6xl px-5 pt-6 pb-16 sm:px-8">
            <div className="max-w-xl bg-cream px-6 py-8 text-case-ink shadow-[0_20px_40px_rgb(0_0_0/0.35)] sm:px-10">
              {state.status === 'loading' && (
                <Opening fileName={state.fileName} />
              )}
              {state.status === 'needs-password' && (
                <PasswordPrompt fileName={state.fileName} incorrect={state.incorrect} onSubmit={submitPassword} onCancel={reset} />
              )}
              {state.status === 'error' && (
                <div className="flex flex-col gap-4">
                  <ErrorMessage kind={state.kind} fileName={state.fileName} />
                  <DropZone onFile={openFile} compact />
                </div>
              )}
            </div>
          </main>
        </div>
      )}
    </div>
  );
}

/** Shown while a file is dragged over the window: the whole page is the drop target. */
function DropOverlay() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-[60] flex items-center justify-center bg-night/80 p-6">
      <div className="marching flex flex-col items-center gap-2 px-10 py-12 text-center text-case-ink shadow-[0_20px_40px_rgb(0_0_0/0.4)]">
        <p className="text-[32px] font-extrabold tracking-[-0.03em]">Drop it to open</p>
        <p className="inline-flex items-center gap-2 font-semibold text-teal">
          <span className="size-2 rounded-full bg-teal" />
          Opens in this tab. Not uploaded.
        </p>
      </div>
    </div>
  );
}

/**
 * While the file is read: a page being scanned, so the wait reads as work
 * happening on this device (and says nothing is uploaded, which is true).
 */
function Opening({ fileName }: { fileName: string }) {
  return (
    <div role="status" aria-live="polite" className="flex items-center gap-5">
      <div aria-hidden className="relative h-20 w-16 shrink-0 overflow-hidden border-2 border-case-ink bg-white">
        <div className="mx-2 mt-3 h-1.5 w-8 bg-case-ink" />
        <div className="mx-2 mt-2 h-1 w-10 bg-case-ink/25" />
        <div className="mx-2 mt-1.5 h-1 w-9 bg-case-ink/25" />
        <div className="mx-2 mt-1.5 h-1 w-10 bg-case-ink/25" />
        <div className="mx-2 mt-1.5 h-1 w-7 bg-case-ink/25" />
        <div className="scan-line absolute inset-x-0 top-1/2 h-0.5 bg-stamp shadow-[0_0_8px_2px_rgb(179_38_30/0.45)]" />
      </div>
      <div className="min-w-0">
        <p className="text-[18px] leading-snug">
          Opening <span className="font-semibold [overflow-wrap:anywhere]">{fileName}</span>…
        </p>
        <p className="mt-1 text-[15px] text-teal">Reading it on this device. Nothing is uploaded.</p>
      </div>
    </div>
  );
}
