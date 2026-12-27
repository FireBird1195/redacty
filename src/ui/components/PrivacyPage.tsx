import { useRef } from 'react';
import { useFocusTrap } from '../useFocusTrap';
import { Backdrop } from './Backdrop';
import { Tag } from '../home/caseKit';
import { BRAND } from '../../brand';
import { Icon } from '../Icon';

/**
 * The privacy centre: what Redacty does with your file, what it loads, what
 * it keeps, its limits, and how to check every claim yourself.
 * Rule for this page: every claim has a way to verify it.
 */
export function PrivacyPage({ onClose }: { onClose: () => void }) {
  const closeBtn = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);
  useFocusTrap(root, { onEscape: onClose, initial: closeBtn });

  return (
    <>
      <Backdrop onClose={onClose} className="z-50" />
    <div ref={root} role="dialog" aria-modal="true" aria-labelledby="privacy-title" className="on-dark fade-in fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-night max-ed:top-14 max-ed:rounded-t-xl max-ed:short:top-9" data-testid="privacy-page">
      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-8 sm:py-12">
       <div className="bg-cream px-6 py-8 text-[16px] leading-relaxed text-case-ink shadow-[0_20px_40px_rgb(0_0_0/0.35)] sm:px-10 sm:py-10">
        <div className="mb-8 flex items-start justify-between gap-4">
          <div>
            <Tag>Case notes · Privacy</Tag>
            <h1 id="privacy-title" className="mt-3 text-[30px] leading-tight font-extrabold tracking-[-0.02em] sm:text-[36px]">
              How {BRAND.name} keeps your file private
            </h1>
          </div>
          <button
            ref={closeBtn}
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid size-11 shrink-0 place-items-center rounded-full border-2 border-case-ink hover:bg-case-ink hover:text-cream"
          >
            <Icon name="close" className="size-5" />
          </button>
        </div>

        <Section title="Your file never leaves this device">
          <p>
            {BRAND.name} is a web page that does all its work inside your browser tab. There is no {BRAND.name} server that receives
            files, no account, and no analytics. The page's security policy blocks it from talking to any other site, and
            the site it comes from is plain files with nothing that could accept an upload. The only things the page fetches
            from there are its own program files.
          </p>
          <Check>
            Open your browser's developer tools (F12), choose the Network tab, then open a file and redact it. You'll see
            the page's own files load. You won't see your file, its text, or anything about it being sent.
          </Check>
          <Check>
            Load {BRAND.name}, then turn off Wi-Fi or mobile data. Open a file, redact it and export it. Opening, boxing and exporting
            still work, because none of them needs the internet. (The readers for QR codes and for text in images come from {BRAND.name}'s own site. On a computer they download in the background as soon as the page opens. On a phone the image reader (about 27 MB, and 4 MB more for Hindi) downloads the first time a file has an image to read, so that first time needs a connection, and the app tells you if it couldn't.)
          </Check>
        </Section>

        <Section title="Redaction removes the information, not just hides it">
          <p>
            Many tools draw a black rectangle over text but leave the text underneath, where anyone can copy it. {BRAND.name}{' '}
            instead turns every page into a picture, paints the boxes into that picture, and builds a new PDF from the
            pictures. The original text, hidden layers, form fields, comments, attachments, scripts and metadata are not
            copied into the new file.
          </p>
          <p>Before you download, {BRAND.name} re-opens the new file and checks it: no text, no metadata, no scripts or attachments, the right pages at the right sizes.</p>
          <p>
            A photo that comes back as a photo is made the same way: a new picture with the boxes painted in, holding nothing but the picture.
            Its location, camera, dates and thumbnail are left out, and {BRAND.name} checks that too.
          </p>
          <Check>
            Open the exported PDF in any reader and try to select or search for text. There is none. Try copying from
            under a black box: nothing comes out.
          </Check>
        </Section>

        <Section title={`What ${BRAND.name} stores on your device`}>
          <p>
            By default, nothing. When you close the file, the app lets go of it and of everything it worked out from it, and your browser frees that memory. (Closing the cookie message is remembered only until you close the tab.) If you turn on "Remember my boxes", the
            browser keeps the positions of your boxes and a fingerprint of the file (a code that can't be turned back into
            the file) for 7 days, so you can pick up where you left off. Never the file or its text. "Forget all saved
            boxes" deletes them at once.
          </p>
          <p>
            If you save a layout, the browser keeps its name, where your boxes were, and a few of the form's own words beside
            them (like "Employee name" or "PAN"), so {BRAND.name} can find the same spots next time. Never the file, or
            anything you hid. It stays until you delete it from Saved Layouts.
          </p>
        </Section>

        <Section title="What automatic suggestions can and can't do">
          <p>
            {BRAND.name} looks for patterns like PAN, Aadhaar, phone numbers, account numbers, names and dates of birth next to
            their labels, addresses ending in a real PIN code, QR codes, barcodes and photos. It suggests; you decide. Nothing is removed until you accept it.
          </p>
          <p>
            Patterns can miss things (an unusual name, an address with no label or PIN code, handwriting) and can flag things that
            aren't sensitive. Text inside images and scans is read automatically on your device after the file opens, and that reading can make mistakes. Always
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

       </div>
      </div>
    </div>
    </>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-7">
      <h2 className="mb-2 text-[20px] font-bold">{title}</h2>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

function Check({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex gap-3 rounded-md border-2 border-teal/60 bg-teal/5 px-4 py-3">
      <span aria-hidden className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-teal text-[13px] font-bold text-cream">✓</span>
      <span>
        <span className="font-bold">Check it yourself: </span>
        {children}
      </span>
    </p>
  );
}
