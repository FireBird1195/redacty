import { DropZone } from './ui/components/DropZone';
import { ErrorMessage } from './ui/components/ErrorMessage';
import { Header } from './ui/components/Header';
import { PasswordPrompt } from './ui/components/PasswordPrompt';
import { BRAND } from './brand';
import { useDocument } from './state/useDocument';
import { PrivacyPage } from './ui/components/PrivacyPage';
import { link } from './ui/kit';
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

  return (
    <div className="flex h-full flex-col">
      {privacyOpen && <PrivacyPage onClose={closePrivacy} />}
      {state.status === 'ready' ? (
        <main className="flex min-h-0 flex-1 flex-col">
          <Suspense fallback={<p role="status" className="p-6 text-ink-2">Loading the editor…</p>}>
            <Viewer key={state.doc.info.id} doc={state.doc} onClose={reset} onPrivacy={openPrivacy} />
          </Suspense>
        </main>
      ) : (
        <>
          <Header onHome={state.status === 'idle' ? undefined : reset} onPrivacy={openPrivacy} />
          <main className="flex-1 overflow-y-auto bg-shade">
            <div className="mx-auto grid w-full max-w-5xl gap-10 px-5 py-10 sm:px-8 md:grid-cols-[minmax(0,1fr)_380px] md:gap-14 md:py-16">
              <div className="min-w-0">
                {state.status === 'idle' && (
                  <>
                    <h1 className="max-w-[16ch] text-[32px] leading-[1.15] font-bold tracking-[-0.015em] sm:text-[40px]">{BRAND.headline}</h1>
                    <p className="mt-4 max-w-[52ch] text-[17px] text-ink-2">
                      The file opens in this browser tab. You mark what to hide, and you download a new PDF with those parts
                      burned in as solid black. The original text underneath is gone, not just covered.
                    </p>
                    <HowToCheck onPrivacy={openPrivacy} />
                  </>
                )}
                {state.status === 'loading' && (
                  <p role="status" aria-live="polite" className="text-lg">
                    Opening <span className="font-semibold">{state.fileName}</span>…
                  </p>
                )}
                {state.status === 'needs-password' && (
                  <PasswordPrompt fileName={state.fileName} incorrect={state.incorrect} onSubmit={submitPassword} onCancel={reset} />
                )}
                {state.status === 'error' && (
                  <div className="flex max-w-md flex-col gap-4">
                    <ErrorMessage kind={state.kind} fileName={state.fileName} />
                    <DropZone onFile={openFile} compact />
                  </div>
                )}
              </div>
              {state.status === 'idle' && (
                <div className="md:pt-2">
                  <DropZone onFile={openFile} />
                  <p className="mt-4 text-sm text-ink-2">
                    No PDF to hand?{' '}
                    <button type="button" onClick={openSample} className={link}>
                      Try a sample payslip
                    </button>{' '}
                    with invented details.
                  </p>
                  {sampleError && (
                    <p role="alert" className="mt-2 text-sm text-error">
                      The sample couldn't be loaded. Check your connection and try again.
                    </p>
                  )}
                </div>
              )}
            </div>
          </main>
        </>
      )}
    </div>
  );
}

/** Claims on the home page come with a way to check them. */
function HowToCheck({ onPrivacy }: { onPrivacy: () => void }) {
  return (
    <section aria-labelledby="check-title" className="mt-10 max-w-[56ch] border-t border-rule pt-6">
      <h2 id="check-title" className="font-semibold">
        How to check this yourself
      </h2>
      <ul className="mt-3 space-y-3 text-ink-2">
        <li>
          <span className="font-medium text-ink">Nothing is uploaded.</span> Open your browser's developer tools, choose
          the Network tab, then open a PDF here. No request carries your file.
        </li>
        <li>
          <span className="font-medium text-ink">The export is checked before you download it.</span> The new file is
          reopened and tested: no text layer, no metadata, no hidden attachments or scripts. You see each result.
        </li>
        <li>
          <span className="font-medium text-ink">The code is public.</span> Read it, and its tests, on{' '}
          <a href={BRAND.repoUrl} target="_blank" rel="noopener noreferrer" className={link}>
            GitHub
          </a>
          . MIT licence.
        </li>
        <li>
          <span className="font-medium text-ink">What it can't do.</span> Suggestions can miss things, especially
          handwriting and unusual layouts. You check every page before sharing.{' '}
          <button type="button" onClick={onPrivacy} className={link}>
            More on privacy
          </button>
        </li>
      </ul>
    </section>
  );
}
