import { DropZone } from './ui/components/DropZone';
import { ErrorMessage } from './ui/components/ErrorMessage';
import { Header } from './ui/components/Header';
import { PasswordPrompt } from './ui/components/PasswordPrompt';
import { PrivacyNote } from './ui/components/PrivacyNote';
import { Mascot, MascotEatingBars } from './ui/brand/Mascot';
import { BRAND } from './brand';
import { useDocument } from './state/useDocument';
import { PrivacyPage } from './ui/components/PrivacyPage';
import { lazy, Suspense, useCallback, useState } from 'react';

// The editor (and the PDF engine it needs) loads only once a file is chosen.
const Viewer = lazy(() => import('./ui/components/Viewer').then((m) => ({ default: m.Viewer })));

export default function App() {
  const { state, openFile, submitPassword, reset } = useDocument();
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const closePrivacy = useCallback(() => setPrivacyOpen(false), []);
  // While editing, the logo asks the editor to close, so unsaved boxes get the same "discard?" check.
  const [closeRequest, setCloseRequest] = useState(0);

  return (
    <div className="flex h-full flex-col">
      <Header
        onHome={state.status === 'idle' ? undefined : state.status === 'ready' ? () => setCloseRequest((n) => n + 1) : reset}
        onPrivacy={() => setPrivacyOpen(true)} />
      {privacyOpen && <PrivacyPage onClose={closePrivacy} />}
      <main className="flex min-h-0 flex-1 flex-col">
        {state.status === 'ready' ? (
          <Suspense fallback={<p role="status" className="p-6 text-center text-muted">Loading the editor…</p>}>
            <Viewer key={state.doc.info.id} doc={state.doc} onClose={reset} closeRequest={closeRequest} />
          </Suspense>
        ) : (
          <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-7 px-4 py-10">
            {state.status === 'idle' && (
              <>
                <div className="text-center">
                  <h1 className="text-3xl font-bold tracking-tight text-balance sm:text-5xl">{BRAND.tagline}</h1>
                  <p className="mx-auto mt-4 max-w-xl text-base text-muted sm:text-lg">
                    Redact sensitive information from PDFs permanently, before sharing them with anyone.
                  </p>
                </div>
                <div className="relative">
                  <div className="pointer-events-none absolute -top-14 right-2 hidden sm:block">
                    <MascotEatingBars size={64} />
                  </div>
                  <DropZone onFile={openFile} />
                </div>
                <ul className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-muted" aria-label="Why it's safe">
                  {['Processed locally in your browser', 'No document uploads to any server', 'Permanent redaction, checked before download'].map(
                    (t) => (
                      <li key={t} className="flex items-center gap-1.5">
                        <span aria-hidden className="inline-block size-2 bg-cyan" />
                        {t}
                      </li>
                    ),
                  )}
                </ul>
                <PrivacyNote />
              </>
            )}
            {state.status === 'loading' && (
              <div role="status" aria-live="polite" className="flex flex-col items-center gap-3 text-muted">
                <Mascot state="thinking" size={56} />
                <p>
                  Opening <span className="font-medium text-ink">{state.fileName}</span>…
                </p>
              </div>
            )}
            {state.status === 'needs-password' && (
              <PasswordPrompt
                fileName={state.fileName}
                incorrect={state.incorrect}
                onSubmit={submitPassword}
                onCancel={reset}
              />
            )}
            {state.status === 'error' && (
              <>
                <ErrorMessage kind={state.kind} fileName={state.fileName} />
                <DropZone onFile={openFile} compact />
              </>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
