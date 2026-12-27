import { useRef, type ReactNode } from 'react';
import { useFocusTrap } from '../useFocusTrap';
import { Backdrop } from '../components/Backdrop';
import { BRAND, contactHref } from '../../brand';
import { Tag } from './caseKit';
import { Icon } from '../Icon';

/**
 * The small print, as cream sheets on the desk: the privacy policy and the
 * open-source licences. Plain language; nothing here promises more than the
 * app does.
 */
export function InfoDoc({ doc, onClose }: { doc: 'policy' | 'licences'; onClose: () => void }) {
  const closeBtn = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);
  useFocusTrap(root, { onEscape: onClose, initial: closeBtn });

  const title = doc === 'policy' ? 'Privacy policy' : 'Credits';
  return (
    <>
      <Backdrop onClose={onClose} className="z-50" />
    <div ref={root} role="dialog" aria-modal="true" aria-labelledby="info-title" className="on-dark fade-in fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-night max-ed:top-14 max-ed:rounded-t-xl max-ed:short:top-9" data-testid="info-doc">
      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-8 sm:py-12">
        <div className="bg-cream px-6 py-8 text-case-ink shadow-[0_20px_40px_rgb(0_0_0/0.35)] sm:px-10 sm:py-10">
          <div className="flex items-start justify-between gap-4">
            <div>
              <Tag>{doc === 'policy' ? 'The small print' : 'Credits'}</Tag>
              <h1 id="info-title" className="mt-3 text-[32px] leading-tight font-extrabold tracking-[-0.03em]">
                {title}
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
          <div className="mt-6 space-y-6 text-[16px] leading-relaxed">{doc === 'policy' ? <Policy /> : <Licences />}</div>
        </div>
      </div>
    </div>
    </>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="text-[19px] font-bold">{title}</h2>
      <div className="mt-2 space-y-3">{children}</div>
    </section>
  );
}

function Policy() {
  return (
    <>
      <p className="tw-label text-[11px] text-case-ink-2">Last updated 26 December 2026</p>
      <p>
        Short version: {BRAND.name} doesn't collect your files or anything about you. It has no accounts, no analytics and no
        advertising.
      </p>
      <Part title="Your files">
        <p>
          Your file is opened and changed by your own browser, on your device. It is never sent to {BRAND.name} or anyone else.
          Photos and Word files are converted the same way, on your device. Only the picture itself goes into the finished photo or
          PDF: the photo's location, camera and date details are left out.
          When you close it or leave the page, the app lets go of it and your browser frees the memory. The page's security policy stops it from contacting any
          other website.
        </p>
      </Part>
      <Part title="What is stored on your device">
        <p>
          Nothing, unless you switch on "Remember my boxes" or save a layout. (Closing the cookie message is remembered only until you close
          the tab, and never sent anywhere.) With "Remember my boxes" on, your browser keeps the positions of your boxes and a
          fingerprint of the file (a code that can't be turned back into the file) for 7 days, so you can pick up where you
          left off. Never the file, its text or any detected values. You can clear it from the same setting.
        </p>
        <p>
          A saved layout holds the name you give it, where your boxes were, and a few of the form's own words beside them (like
          "Employee name"). Never the file, or anything you hid. It stays until you delete it from Saved Layouts. While several
          files are open, what {BRAND.name} learns from one to help with the next is kept in memory only.
        </p>
      </Part>
      <Part title="What the website host sees">
        <p>
          Like any website, the server that delivers these pages receives standard technical information when you load them,
          such as your IP address and browser type. That is handled by the hosting provider under its own policy. It never
          includes your file.
        </p>
      </Part>
      <Part title="Emails you send">
        <p>
          "Contact me" and "What did we miss?" open your own email app with a short message ready. Nothing from your document
          is included, and nothing is sent until you press send. If you write, your email is used only to reply to you.
        </p>
      </Part>
      <Part title="Sharing the redacted copy">
        <p>
          When the redacted file is ready, "Send it" offers WhatsApp, Gmail and email. On a phone it opens your phone's own
          share menu with the redacted copy attached; you pick the app and the person. On a computer it saves the redacted
          copy to your downloads and opens the app, so you attach it yourself. Either way, only the redacted copy can be
          shared, never the original, and {BRAND.name} doesn't see where it goes. Those apps have their own privacy policies.
        </p>
      </Part>
      <Part title="Links to other sites">
        <p>
          The LinkedIn icon opens the maker's LinkedIn profile in a new tab. LinkedIn is a separate site with its own privacy
          policy. Redacty sends it nothing.
        </p>
      </Part>
      <Part title="Questions">
        <p>
          Write to{' '}
          <a href={contactHref(`${BRAND.name} privacy question`)} className="font-semibold underline underline-offset-4">
            {BRAND.contactEmail}
          </a>
          . If this policy changes, the date at the top changes too.
        </p>
      </Part>
    </>
  );
}

const LIBS: { name: string; use: string; licence: string }[] = [
  { name: 'PDF.js', use: 'Opens and draws PDF pages', licence: 'Apache-2.0' },
  { name: 'pdf-lib (Cantoo fork)', use: 'Builds the redacted PDF', licence: 'MIT' },
  { name: 'docTR (Mindee) and OnnxTR', use: 'The two small networks that find and read text inside images (OCR)', licence: 'Apache-2.0' },
  { name: 'PaddleOCR (PP-OCRv5, Devanagari)', use: 'The small network that reads Hindi words inside images', licence: 'Apache-2.0' },
  { name: 'ONNX Runtime Web', use: 'Runs those networks in your browser', licence: 'MIT' },
  { name: 'Tesseract.js', use: 'Reads text inside images on older browsers that cannot run the networks', licence: 'Apache-2.0' },
  { name: 'Tesseract English data', use: 'Language data for that older reader', licence: 'Apache-2.0' },
  { name: 'zxing-wasm', use: 'Reads QR codes and barcodes', licence: 'MIT' },
  { name: 'docx-preview', use: 'Lays out Word files so they can become a PDF', licence: 'Apache-2.0' },
  { name: 'JSZip', use: 'Opens Word files (they are zip files inside)', licence: 'MIT' },
  { name: 'client-zip', use: 'Puts several redacted files into one zip', licence: 'MIT' },
  { name: 'Name model training lists', use: 'Public lists the tiny name model learned from: indian-names, outkast (Census 2011 surnames), popular-english-words, india-cities-towns, indian-cities-database, india-pincode. Only the learned numbers ship', licence: 'ISC / MIT' },
  { name: 'Naamapadam (AI4Bharat)', use: 'Public news sentences with names marked, which the small Hindi name model learned from. Only the learned numbers ship', licence: 'CC0-1.0' },
  { name: 'All India Pincode Directory', use: "India Post's list of PIN codes and post offices (data.gov.in), via the india-pincode package, to tell a real PIN code from any six-digit number. Towns from india-cities-towns and indian-cities-database", licence: 'GODL-India / MIT / ISC' },
  { name: 'libheif (libheif-js)', use: 'Opens iPhone HEIC photos, loaded only when you open one', licence: 'LGPL-3.0' },
  { name: 'React', use: 'The interface', licence: 'MIT' },
  { name: 'Inter Tight', use: 'Main typeface', licence: 'OFL-1.1' },
  { name: 'Courier Prime', use: 'Typewriter labels', licence: 'OFL-1.1' },
];

function Licences() {
  return (
    <>
      <p>
        {BRAND.name} stands on the shoulders of these open-source projects. Every one of them is bundled and served
        from this site, never from a third-party server.
      </p>
      <dl className="border-t-2 border-case-ink">
        {LIBS.map((l) => (
          <div key={l.name} className="dash-rule grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 py-3">
            <dt className="font-semibold">{l.name}</dt>
            <dd className="tw-label row-span-2 self-center text-[11px] text-case-ink-2">{l.licence}</dd>
            <dd className="text-[15px] text-case-ink-2">{l.use}</dd>
          </div>
        ))}
      </dl>
      <p>Full licence texts are in each project's own repository. Thank you to everyone who builds these in the open.</p>
    </>
  );
}
