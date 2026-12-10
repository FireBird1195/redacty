import { DropZone } from './ui/components/DropZone';
import { ErrorMessage } from './ui/components/ErrorMessage';
import { Wordmark } from './ui/brand/Wordmark';
import { Home, type InfoPage } from './ui/home/Home';
import { InfoDoc } from './ui/home/InfoDoc';
import { useWindowFileDrop } from './ui/home/useWindowFileDrop';
import { PasswordPrompt } from './ui/components/PasswordPrompt';
import { BRAND } from './brand';
import { useDocument } from './state/useDocument';
import { PrivacyPage } from './ui/components/PrivacyPage';
import { lazy, Suspense, useCallback, useState } from 'react';

// The editor (and the PDF engine it needs) loads only once a file is chosen.
const Viewer = lazy(() => import('./ui/components/Viewer').then((m) => ({ default: m.Viewer })));

/** Bundled with the app: an invented payslip, so people can try it before using a real document. */
const SAMPLE_URL = './sample/sample-payslip.pdf';

export default function App() {
  const { state, openFile, submitPassword, reset } = useDocument();
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const openPrivacy = useCallback(() => setPrivacyOpen(true), []);
  const closePrivacy = useCallback(() => setPrivacyOpen(false), []);
  const [sampleError, setSampleError] = useState(false);
  const [info, setInfo] = useState<'policy' | 'licences' | null>(null);
  const closeInfo = useCallback(() => setInfo(null), []);
  const showInfo = useCallback((page: InfoPage) => (page === 'privacy' ? setPrivacyOpen(true) : setInfo(page)), []);

  async function openSample() {
    setSampleError(false);
    try {
      // Fetched from this site only (the security policy allows nothing else).
      const res = await fetch(SAMPLE_URL);
      if (!res.ok) throw new Error(String(res.status));
      openFile(new File([await res.blob()], 'sample-payslip.pdf', { type: 'application/pdf' }));
    } catch {
      setSampleError(true);
    }
  }

  const dragging = useWindowFileDrop(openFile, state.status !== 'ready' && state.status !== 'loading' && !privacyOpen && !info);

  return (
    // The editor fills the window; the other screens scroll as a normal page.
    <div className={state.status === 'ready' ? 'flex h-full flex-col' : 'flex min-h-full flex-col'}>
      {privacyOpen && <PrivacyPage onClose={closePrivacy} />}
      {info && <InfoDoc doc={info} onClose={closeInfo} />}
      {dragging && <DropOverlay />}
      {state.status === 'ready' ? (
        <main className="flex min-h-0 flex-1 flex-col">
          <Suspense fallback={<p role="status" className="p-6 text-ink-2">Loading the editor…</p>}>
            <Viewer key={state.doc.info.id} doc={state.doc} onClose={reset} onPrivacy={openPrivacy} />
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
                <p role="status" aria-live="polite" className="text-lg">
                  Opening <span className="font-semibold">{state.fileName}</span>…
                </p>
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
      <div className="flex flex-col items-center gap-2 rounded-2xl border-4 border-dashed border-gold bg-cream px-10 py-12 text-center text-case-ink">
        <p className="text-[32px] font-extrabold tracking-[-0.03em]">Drop it to open</p>
        <p className="inline-flex items-center gap-2 font-semibold text-teal">
          <span className="size-2 rounded-full bg-teal" />
          Opens in this tab. Not uploaded.
        </p>
      </div>
    </div>
  );
}
