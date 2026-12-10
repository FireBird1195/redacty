import { useEffect, useRef } from 'react';
import { btn } from '../kit';
import { BRAND } from '../../brand';

/**
 * The privacy centre: what Redacty does with your file, what it loads, what
 * it keeps, its limits, and how to check every claim yourself.
 * Rule for this page: every claim has a way to verify it.
 */
export function PrivacyPage({ onClose }: { onClose: () => void }) {
  const closeBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="privacy-title" className="fixed inset-0 z-50 overflow-y-auto bg-void" data-testid="privacy-page">
      <div className="mx-auto max-w-2xl px-5 py-8 text-[15px] leading-relaxed text-ink/90">
        <div className="mb-6 flex items-center justify-between">
          <h1 id="privacy-title" className="text-2xl font-semibold tracking-tight">
            How {BRAND.name} keeps your file private
          </h1>
          <button ref={closeBtn} type="button" onClick={onClose} className={btn.secondary}>
            Close
          </button>
        </div>

        <Section title="Your file never leaves this device">
          <p>
            {BRAND.name} is a web page that does all its work inside your browser tab. There is no {BRAND.name} server that receives
            files, no account, and no analytics. The page's security policy only lets it talk to the site it came from,
            and the only things it fetches from there are its own program files.
          </p>
          <Check>
            Open your browser's developer tools (F12), choose the Network tab, then open a PDF and redact it. You'll see
            the page's own files load. You won't see your PDF, its text, or anything about it being sent.
          </Check>
          <Check>
            Load {BRAND.name}, then turn off Wi-Fi or mobile data. Open a PDF, redact it and export it. Everything still works,
            because nothing needs the internet. (The optional readers for QR codes and for text in images are downloaded from {BRAND.name}'s own site the first time they're used, so they need a connection that first time.)
          </Check>
        </Section>

        <Section title="Redaction removes the information, not just hides it">
          <p>
            Many tools draw a black rectangle over text but leave the text underneath, where anyone can copy it. {BRAND.name}
            instead turns every page into a picture, paints the boxes into that picture, and builds a new PDF from the
            pictures. The original text, hidden layers, form fields, comments, attachments, scripts and metadata are not
            copied into the new file.
          </p>
          <p>Before you download, {BRAND.name} re-opens the new file and checks it: no text, no metadata, no scripts or attachments, the right pages at the right sizes.</p>
          <Check>
            Open the exported PDF in any reader and try to select or search for text. There is none. Try copying from
            under a black box: nothing comes out.
          </Check>
        </Section>

        <Section title={`What ${BRAND.name} stores on your device`}>
          <p>
            By default, nothing. When you close the file it's gone from memory. If you turn on "Remember my boxes", the
            browser keeps the positions of your boxes and a fingerprint of the file (a code that can't be turned back into
            the file) for 7 days, so you can pick up where you left off. Never the PDF or its text. "Forget all saved
            boxes" deletes them at once.
          </p>
        </Section>

        <Section title="What automatic suggestions can and can't do">
          <p>
            {BRAND.name} looks for patterns like PAN, Aadhaar, phone numbers, account numbers, names and dates of birth next to
            their labels, QR codes, barcodes and photos. It suggests; you decide. Nothing is removed until you accept it.
          </p>
          <p>
            Patterns can miss things (an unusual name, an address without a label, handwriting) and can flag things that
            aren't sensitive. Text inside images and scans is read only when you ask, and reading can make mistakes. Always
            look over every page yourself before exporting.
          </p>
        </Section>

        <Section title="Trade-offs, honestly">
          <ul className="list-disc space-y-1 pl-5">
            <li>The exported file has no selectable text, because the text was removed on purpose.</li>
            <li>It's usually larger than the original, because pages become pictures.</li>
            <li>Form fields and links stop being interactive; their visible appearance is kept.</li>
          </ul>
        </Section>

        <Section title="Open source">
          <p>
            Every line of {BRAND.name} is public, so anyone can check these claims:{' '}
            <a className="text-cyan underline" href={BRAND.repoUrl} target="_blank" rel="noopener noreferrer">
              github.com/FireBird1195/redacty
            </a>
            .
          </p>
        </Section>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-7">
      <h2 className="mb-2 text-lg font-semibold text-ink">{title}</h2>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

function Check({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-lg bg-navy p-3 font-mono text-[13px] ring-1 ring-line">
      <span className="font-sans font-medium text-cyan">Check it yourself: </span>
      {children}
    </p>
  );
}
