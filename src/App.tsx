import { DropZone } from './ui/components/DropZone';
import { ErrorMessage } from './ui/components/ErrorMessage';
import { Header } from './ui/components/Header';
import { PasswordPrompt } from './ui/components/PasswordPrompt';
import { PrivacyNote } from './ui/components/PrivacyNote';
import { useDocument } from './state/useDocument';
import { PrivacyPage } from './ui/components/PrivacyPage';
import { lazy, Suspense, useCallback, useState } from 'react';

// The editor (and the PDF engine it needs) loads only once a file is chosen.
const Viewer = lazy(() => import('./ui/components/Viewer').then((m) => ({ default: m.Viewer })));

export default function App() {
  const { state, openFile, submitPassword, reset } = useDocument();
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const closePrivacy = useCallback(() => setPrivacyOpen(false), []);

  return (
    <div className="flex h-full flex-col">
      <Header onHome={state.status === 'idle' ? undefined : reset} onPrivacy={() => setPrivacyOpen(true)} />
      {privacyOpen && <PrivacyPage onClose={closePrivacy} />}
      <main className="flex min-h-0 flex-1 flex-col">
        {state.status === 'ready' ? (
          <Suspense fallback={<p role="status" className="p-6 text-center text-stone-600">Loading the editor…</p>}>
            <Viewer key={state.doc.info.id} doc={state.doc} onClose={reset} />
          </Suspense>
        ) : (
          <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-6 px-4 py-10">
            {state.status === 'idle' && (
              <>
                <div className="text-center">
                  <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Redact PDFs privately.</h1>
                  <p className="mt-3 text-stone-600">
                    Permanently remove sensitive details. Your file is processed on this device and never uploaded.
                  </p>
                </div>
                <DropZone onFile={openFile} />
                <PrivacyNote />
              </>
            )}
            {state.status === 'loading' && (
              <div role="status" aria-live="polite" className="flex flex-col items-center gap-3 text-stone-600">
                <span className="size-8 animate-spin rounded-full border-2 border-stone-300 border-t-stone-900" />
                <p>
                  Opening <span className="font-medium text-stone-900">{state.fileName}</span>…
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
