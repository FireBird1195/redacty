/**
 * Top of the app. Shows the home page until files are picked, then the
 * workspace (src/ui/files), which opens them and holds the editor. That and
 * the PDF engine are lazy-loaded, so the home page stays small.
 */
import { Opening } from './ui/files/Opening';
import { Home, type InfoPage, type SampleKind } from './ui/home/Home';
import { InfoDoc } from './ui/home/InfoDoc';
import { useWindowFileDrop } from './ui/home/useWindowFileDrop';
import { PrivacyPage } from './ui/components/PrivacyPage';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';

// The editor (and the PDF engine it needs) loads only once a file is chosen.
const Workspace = lazy(() => import('./ui/files/Workspace').then((m) => ({ default: m.Workspace })));

/** Bundled with the app: an invented payslip, so people can try it before using a real document. */
const SAMPLES: Record<SampleKind, string> = { payslip: 'sample-payslip.pdf', statement: 'sample-bank-statement.pdf' };

export default function App() {
  // What the person picked. Each pick gets a fresh workspace.
  const [opened, setOpened] = useState<{ files: File[]; key: number } | null>(null);
  const openFiles = useCallback((files: File[]) => files.length > 0 && setOpened((o) => ({ files, key: (o?.key ?? 0) + 1 })), []);
  const close = useCallback(() => setOpened(null), []);
  const [stuck, setStuck] = useState(false);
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
      openFiles([new File([await res.blob()], name, { type: 'application/pdf' })]);
    } catch {
      setSampleError(true);
    }
  }

  // The editor and the finished screen fill the window and scroll inside
  // their own panes. Lock the window itself while they're open, so nothing
  // (a hidden label, a long list, a scroll that runs past the last page) can
  // ever move it off the editor.
  const editorOpen = opened !== null;
  useEffect(() => {
    document.documentElement.classList.toggle('editor-open', editorOpen);
    return () => document.documentElement.classList.remove('editor-open');
  }, [editorOpen]);

  const dragging = useWindowFileDrop(openFiles, (!opened || stuck) && !privacyOpen && !info);

  return (
    // The editor fills the window; the other screens scroll as a normal page.
    <div className={editorOpen ? 'relative flex h-full flex-col overflow-clip' : 'flex min-h-full flex-col'}>
      {privacyOpen && <PrivacyPage onClose={closePrivacy} />}
      {info && <InfoDoc doc={info} onClose={closeInfo} />}
      {dragging && <DropOverlay />}
      {opened ? (
        <main className="flex min-h-0 flex-1 flex-col">
          <Suspense
            fallback={
              <div className="on-dark flex flex-1 items-start justify-center bg-night px-5 pt-16 text-chalk">
                <div className="w-full max-w-xl bg-cream px-6 py-8 text-case-ink sm:px-10">
                  <Opening fileName={opened.files[0].name} />
                </div>
              </div>
            }
          >
            <Workspace key={opened.key} files={opened.files} onClose={close} onFiles={openFiles} onPrivacy={openPrivacy} onStuck={setStuck} />
          </Suspense>
        </main>
      ) : (
        <div className="flex flex-1 flex-col">
          <Home onFile={openFiles} onSample={openSample} sampleError={sampleError} onInfo={showInfo} />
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
