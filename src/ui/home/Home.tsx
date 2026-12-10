import { useRef, type ReactNode } from 'react';
import { BRAND } from '../../brand';
import { Wordmark } from '../brand/Wordmark';
import { CardRow, PaperClip, Sheet, Stamp, Sticky, Tag, Tick } from './caseKit';

export type InfoPage = 'privacy' | 'policy' | 'licences';

interface Props {
  onFile: (file: File) => void;
  onSample: () => void;
  sampleError: boolean;
  onInfo: (page: InfoPage) => void;
}

const ISSUES_URL = `${BRAND.repoUrl}/issues/new`;

/**
 * The landing page, styled as a case file on a dark desk.
 * Order: the one big action (open a PDF), then how it works and what it
 * finds, then proof, then answers and the small print.
 * Every claim on this page is true of the app as built, and the ones about
 * privacy come with a way to check them.
 */
export function Home({ onFile, onSample, sampleError, onInfo }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const pick = () => input.current?.click();

  return (
    <div className="on-dark flex-1 bg-night bg-[radial-gradient(ellipse_at_top,#2f2925,transparent_60%)] text-chalk">
      <TopBar onInfo={onInfo} />

      <main>
        {/* ── 1. The action ───────────────────────────────────────────── */}
        <section aria-labelledby="hero-title" className="mx-auto grid max-w-6xl gap-12 px-5 pt-8 pb-20 sm:px-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-14 lg:pt-14">
          <div className="relative pt-9">
            {/* Folder tab */}
            <span aria-hidden className="tw-label absolute top-0 left-0 rounded-t-lg bg-manila-edge px-5 pt-2.5 pb-3 text-[11px] text-case-ink-2">
              Case file · your PDF
            </span>
            <PaperClip className="absolute top-3 right-10 z-10 h-16 w-6" />
            <div className="relative rounded-b-xl rounded-tr-xl bg-manila px-6 pt-8 pb-6 text-case-ink shadow-[0_24px_60px_rgb(0_0_0/0.45)] sm:px-10 sm:pt-10 sm:pb-8">
              <p className="tw-label text-[12px] text-case-ink-2">
                File no. 001<span className="hidden sm:inline"> · opens on this device</span>
              </p>
              <h1 id="hero-title" className="mt-3 text-[46px] leading-[0.95] font-extrabold tracking-[-0.02em] sm:text-[68px] lg:text-[76px]">
                Black it out.
                <br />
                For real.
              </h1>
              <Stamp className="mt-4 -rotate-[5deg] text-[15px] sm:absolute sm:top-[150px] sm:right-10 sm:mt-0 sm:-rotate-[9deg] sm:text-[20px]">
                Never uploaded
              </Stamp>
              <p className="mt-5 max-w-[46ch] text-[17px] leading-relaxed sm:text-[18px]">
                Most PDF tools just draw a box on top, and your PAN sits right underneath. {BRAND.name} burns the black
                into the page, right here in your browser. <strong>Your file never leaves your device.</strong>
              </p>

              {/* The drop target. The whole window also accepts a drop or a paste. */}
              <div className="mt-7 rounded-lg border-2 border-dashed border-case-ink/35 bg-cream/70 p-5 sm:p-6">
                <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:gap-6">
                  <button
                    type="button"
                    onClick={pick}
                    className="inline-flex h-16 w-full items-center justify-center gap-3 rounded-lg bg-case-ink sm:w-auto sm:justify-start px-8 text-[20px] font-bold text-cream shadow-[0_4px_0_#000] transition-transform hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-[0_1px_0_#000]"
                  >
                    Open your PDF
                    <svg aria-hidden viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M5 12h14M13 6l6 6-6 6" />
                    </svg>
                  </button>
                  <p className="hidden text-[15px] leading-snug text-case-ink-2 sm:block">
                    or drop it anywhere on this page
                    <span>
                      <br />
                      or paste it with <kbd className="rounded border border-case-ink/30 bg-cream px-1 font-mono text-[13px]">Ctrl</kbd>+
                      <kbd className="rounded border border-case-ink/30 bg-cream px-1 font-mono text-[13px]">V</kbd>
                    </span>
                  </p>
                </div>
                <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[14px] text-case-ink-2">
                  <span className="inline-flex items-center gap-2 font-semibold text-teal">
                    <span aria-hidden className="size-2 rounded-full bg-teal" />
                    Opens in this tab. Not uploaded.
                  </span>
                  <span>Free · No sign-up · Up to 50 MB and 100 pages</span>
                </p>
                <input
                  ref={input}
                  type="file"
                  accept="application/pdf,.pdf"
                  className="sr-only"
                  aria-label="Choose a PDF file"
                  data-testid="file-input"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onFile(file);
                    e.target.value = '';
                  }}
                />
              </div>

              <p className="mt-4 text-[15px]">
                No PDF handy?{' '}
                <button type="button" onClick={onSample} className="font-semibold underline decoration-2 underline-offset-4 hover:decoration-stamp">
                  Try a sample payslip
                </button>{' '}
                <span className="text-case-ink-2">(every detail on it is made up)</span>
              </p>
              {sampleError && (
                <p role="alert" className="mt-2 text-[14px] font-semibold text-stamp">
                  The sample didn't load. Check your connection and try again.
                </p>
              )}

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-case-ink px-5 py-4 text-cream">
                <span className="tw-label text-[11px] text-chalk-dim">Scoreboard</span>
                <span className="flex flex-wrap gap-x-2 text-[17px] font-bold sm:text-[19px]">
                  <span className="whitespace-nowrap">Uploads <span className="text-gold">0</span> ·</span>
                  <span className="whitespace-nowrap">Sign-ups <span className="text-gold">0</span> ·</span>
                  <span className="whitespace-nowrap">Trackers <span className="text-gold">0</span></span>
                </span>
              </div>
            </div>
          </div>

          {/* Why this exists: the fake black box, as a closed case. */}
          <div className="lg:pt-16">
            <Sheet className="lg:rotate-[1.2deg]" labelledBy="case-title">
              <Tag>Case #002 · The fake black box</Tag>
              <h2 id="case-title" className="mt-4 text-[30px] leading-[1.05] font-extrabold tracking-[-0.02em] sm:text-[34px]">
                Covered isn't gone
              </h2>
              <dl className="mt-5 border-t-2 border-case-ink">
                <CardRow label="The crime">Someone shares a payslip with a black box drawn over the PAN.</CardRow>
                <CardRow label="The theory">
                  <span className="text-case-ink-2 line-through decoration-stamp decoration-2">It's hidden. Nobody can read it.</span>
                </CardRow>
                <CardRow label="The truth">
                  The text is still underneath. Select, copy, paste. <strong>There's the PAN.</strong>
                </CardRow>
                <CardRow label="Cracked by">Turning every page into an image, then checking the file before you get it.</CardRow>
              </dl>
              <Stamp className="mt-6 -rotate-6 text-[18px]">Case closed</Stamp>
            </Sheet>
          </div>
        </section>

        {/* ── 2. Features and how it works ────────────────────────────── */}
        <div className="mx-auto max-w-6xl space-y-12 px-5 pb-20 sm:px-8 lg:space-y-16">
          <header id="how" className="scroll-mt-20">
            <p className="tw-label text-gold">How it works</p>
            <h2 className="mt-2 text-[36px] leading-tight font-extrabold tracking-[-0.02em] sm:text-[48px]">Three steps. Zero uploads.</h2>
          </header>

          <Sheet labelledBy="steps-title">
            <Tag>Exhibit A · The process</Tag>
            <h3 id="steps-title" className="sr-only">
              The three steps
            </h3>
            <ol className="mt-8 grid gap-8 md:grid-cols-3 md:gap-6">
              <Step n={1} title="Drop your PDF">
                It opens in this tab. No upload, no account, no waiting around.
              </Step>
              <Step n={2} title="Tap what to hide">
                We highlight PANs, Aadhaar numbers, phone numbers and more. You decide what goes black.
              </Step>
              <Step n={3} title="Download the clean copy">
                Every page is flattened into an image, then checked six ways before you get it.
              </Step>
            </ol>
          </Sheet>

          <div className="grid gap-12 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-10">
            <Sheet id="spots" labelledBy="spots-title" className="scroll-mt-20">
              <Tag>Exhibit B · What it spots</Tag>
              <h3 id="spots-title" className="mt-4 text-[28px] leading-tight font-extrabold tracking-[-0.02em] sm:text-[32px]">
                The usual suspects
              </h3>
              <ul className="mt-5">
                <Spot label="IDs">PAN, Aadhaar (checksum checked), passport, voter ID, driving licence, GSTIN, ABHA, vehicle numbers</Spot>
                <Spot label="Money">Bank accounts, card numbers, UPI IDs, IFSC, folio, demat and policy numbers</Spot>
                <Spot label="You">Names and dates of birth next to their labels, phone numbers, emails, addresses</Spot>
                <Spot label="Images">QR codes and barcodes, photos, and text inside scans (read when you ask)</Spot>
              </ul>
              <p className="mt-5 text-[17px] font-semibold">It suggests. You decide. Nothing goes black until you tap it.</p>
              <Sticky className="mt-6 inline-block max-w-[34ch] -rotate-2">
                It can miss things. Skim every page before you share.
              </Sticky>
            </Sheet>

            <Sheet labelledBy="proof-title">
              <Tag>Exhibit C · The proof</Tag>
              <h3 id="proof-title" className="mt-4 text-[28px] leading-tight font-extrabold tracking-[-0.02em] sm:text-[32px]">
                Numbers we're proud of
              </h3>
              <dl className="mt-5 space-y-3">
                <Stat label="Text left in your export" note="Not one copyable character" value="0" />
                <Stat label="Checks before you download" note="Text, details, hidden content and more" value="6" />
                <Stat label="Servers that see your file" note="There isn't one to send it to" value="0" />
              </dl>
              <Stamp className="mt-7 rotate-[-4deg] text-[18px]">Checked every time</Stamp>
            </Sheet>
          </div>

          <div className="grid gap-12 lg:grid-cols-2 lg:gap-10">
            <Sheet labelledBy="check-title">
              <Tag>Exhibit D · Check us</Tag>
              <h3 id="check-title" className="mt-4 text-[28px] leading-tight font-extrabold tracking-[-0.02em] sm:text-[32px]">
                Don't take our word for it
              </h3>
              <ul className="mt-5 space-y-4 text-[16px]">
                <Proof>
                  <strong>Watch the network.</strong> Open DevTools, pick the Network tab, redact a file. Your PDF never shows up.
                </Proof>
                <Proof>
                  <strong>Pull the plug.</strong> Load this page, turn off Wi-Fi, then redact and export. It still works.
                </Proof>
                <Proof>
                  <strong>Try to copy it.</strong> Open the clean copy and select text under a box. There's nothing there.
                </Proof>
                <Proof>
                  <strong>Read the code.</strong>{' '}
                  <a href={BRAND.repoUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
                    It's all on GitHub
                  </a>
                  , tests included. MIT licence.
                </Proof>
              </ul>
            </Sheet>

            <Sheet labelledBy="glance-title">
              <Tag>Exhibit E · At a glance</Tag>
              <h3 id="glance-title" className="mt-4 text-[28px] leading-tight font-extrabold tracking-[-0.02em] sm:text-[32px]">
                The fine print, upfront
              </h3>
              <dl className="mt-5 border-t-2 border-case-ink">
                <CardRow label="Opens">PDFs up to 50 MB and 100 pages, password-protected ones too</CardRow>
                <CardRow label="Runs">In your browser, on your device</CardRow>
                <CardRow label="Costs">Nothing. No sign-up, no watermark</CardRow>
                <CardRow label="Gives you">A new PDF made of images, with the black burned in</CardRow>
                <CardRow label="Skip it if">You need the text to stay searchable, or want it fully automatic</CardRow>
              </dl>
            </Sheet>
          </div>
        </div>

        {/* ── 3. Questions ────────────────────────────────────────────── */}
        <section id="faq" aria-labelledby="faq-title" className="mx-auto max-w-3xl scroll-mt-20 px-5 pb-20 sm:px-8">
          <p className="tw-label text-gold">Case notes</p>
          <h2 id="faq-title" className="mt-2 text-[36px] leading-tight font-extrabold tracking-[-0.02em] sm:text-[48px]">
            Questions, answered
          </h2>
          <div className="mt-8 divide-y divide-chalk/15 border-y border-chalk/15">
            <Faq q="Is my file uploaded anywhere?">
              No. Your browser opens it, in this tab. There's no {BRAND.name} server to send it to. To check, open DevTools,
              go to the Network tab and redact a file.
            </Faq>
            <Faq q="Can someone undo the black box?">
              No. Each page becomes a picture with the box painted in, so there's no text underneath to dig out. Before you
              download, {BRAND.name} reopens the new file and confirms it has no text layer.
            </Faq>
            <Faq q="Is it really free?">Yes. No sign-up, no watermark, no premium plan. The code is open source under the MIT licence.</Faq>
            <Faq q="Does it find everything on its own?">
              No, and we won't pretend it does. It spots common Indian IDs, bank details, phone numbers, emails and more, then
              asks you. Handwriting, signatures and unusual layouts need a box from you.
            </Faq>
            <Faq q="Will it work on my phone?">
              Yes. Open a PDF, tap the highlighted bits, export. Very large files are happier on a laptop.
            </Faq>
            <Faq q="My PDF has a password. Now what?">
              Type it in. It's used only in this tab to open the file. The clean copy you download has no password, so share
              it with care.
            </Faq>
            <Faq q="Does it work offline?">
              Yes, once the page has loaded. Reading QR codes and text inside images needs a one-time download from this site
              the first time you use them.
            </Faq>
            <Faq q="What do you keep?">
              Nothing, by default. If you switch on "Remember my boxes", box positions stay in this browser for 7 days. Never
              the PDF or its text.
            </Faq>
          </div>
        </section>

        {/* ── Closer ──────────────────────────────────────────────────── */}
        <section aria-labelledby="steal-title" className="mx-auto max-w-6xl px-5 pb-20 sm:px-8">
          <div className="grid gap-10 rounded-2xl border border-chalk/15 bg-night-2 p-7 sm:p-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:items-end">
            <div>
              <p className="tw-label text-gold">Steal this</p>
              <h2 id="steal-title" className="mt-2 text-[30px] leading-tight font-extrabold tracking-[-0.02em] sm:text-[40px]">
                Before you share any PDF:
              </h2>
              <ol className="mt-6 space-y-5">
                <Rule n={1} title="Redact, don't cover">A black shape or highlight on top hides nothing.</Rule>
                <Rule n={2} title="Check the copy, not the original">Try selecting text under the box. If you can, it isn't redacted.</Rule>
                <Rule n={3} title="Don't upload IDs to random sites">Even the ones that promise to delete them.</Rule>
              </ol>
            </div>
            <div className="rounded-xl border-2 border-gold/60 p-6">
              <p className="text-[20px] font-bold">Got a PDF with secrets?</p>
              <p className="mt-1 text-chalk-dim">Black them out right here. No upload, no sign-up.</p>
              <button
                type="button"
                onClick={pick}
                className="mt-5 inline-flex h-12 items-center gap-2 rounded-lg bg-gold px-6 text-[17px] font-bold text-case-ink hover:brightness-105"
              >
                Open your PDF
              </button>
            </div>
          </div>
        </section>
      </main>

      <Footer onInfo={onInfo} onSample={onSample} />
    </div>
  );
}

function TopBar({ onInfo }: { onInfo: (p: InfoPage) => void }) {
  return (
    <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-5 sm:px-8">
      <span className="rounded-sm bg-cream px-2.5 py-1 text-case-ink">
        <Wordmark />
      </span>
      <nav aria-label="Main" className="flex items-center gap-1 text-[15px] sm:gap-2">
        <a href="#how" className="hidden rounded px-2.5 py-1.5 text-chalk-dim hover:text-chalk md:inline">
          How it works
        </a>
        <a href="#faq" className="hidden rounded px-2.5 py-1.5 text-chalk-dim hover:text-chalk md:inline">
          FAQ
        </a>
        <button type="button" onClick={() => onInfo('privacy')} className="rounded px-2.5 py-1.5 text-chalk-dim hover:text-chalk">
          How privacy works
        </button>
        <span
          title="Your file is opened and edited in this tab. Nothing is uploaded."
          className="ml-1 hidden items-center gap-2 rounded-full border border-teal/60 bg-teal/15 px-3 py-1 text-[13px] text-chalk sm:inline-flex"
        >
          <span aria-hidden className="size-2 rounded-full bg-[#4fc2a6]" />
          Runs on this device
        </span>
      </nav>
    </header>
  );
}

function Footer({ onInfo, onSample }: { onInfo: (p: InfoPage) => void; onSample: () => void }) {
  const item = 'text-chalk-dim hover:text-chalk underline-offset-4 hover:underline text-left';
  return (
    <footer className="border-t border-chalk/15">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-12 sm:px-8 md:grid-cols-[minmax(0,1.3fr)_repeat(3,minmax(0,1fr))]">
        <div>
          <span className="rounded-sm bg-cream px-2.5 py-1 text-case-ink">
            <Wordmark />
          </span>
          <p className="mt-4 max-w-[28ch] text-chalk-dim">Redact PDFs in your browser. Nothing is uploaded, ever.</p>
        </div>
        <FooterCol title="Product">
          <a href="#how" className={item}>How it works</a>
          <a href="#spots" className={item}>What it spots</a>
          <a href="#faq" className={item}>FAQ</a>
          <button type="button" onClick={onSample} className={item}>Try the sample</button>
        </FooterCol>
        <FooterCol title="Trust">
          <button type="button" onClick={() => onInfo('privacy')} className={item}>How privacy works</button>
          <button type="button" onClick={() => onInfo('policy')} className={item}>Privacy policy</button>
          <button type="button" onClick={() => onInfo('licences')} className={item}>Open-source licences</button>
        </FooterCol>
        <FooterCol title="Project">
          <a href={BRAND.repoUrl} target="_blank" rel="noopener noreferrer" className={item}>Source code</a>
          <a href={ISSUES_URL} target="_blank" rel="noopener noreferrer" className={item}>Report a problem</a>
        </FooterCol>
      </div>
      <p className="mx-auto max-w-6xl px-5 pb-10 text-[13px] text-chalk-dim sm:px-8">
        © 2026 {BRAND.name} contributors · MIT licence
      </p>
    </footer>
  );
}

function FooterCol({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <p className="tw-label text-[11px] text-chalk-dim">{title}</p>
      <div className="mt-3 flex flex-col items-start gap-2.5 text-[15px]">{children}</div>
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="relative pl-12 md:pt-12 md:pl-0">
      <span aria-hidden className="absolute top-0 left-0 flex size-9 items-center justify-center rounded-full border-2 border-stamp bg-cream font-mono text-[15px] font-bold text-stamp">
        {String(n).padStart(2, '0')}
      </span>
      {n < 3 && <span aria-hidden className="absolute top-[17px] right-0 left-11 hidden border-t-2 border-dashed border-stamp/50 md:block" />}
      <p className="tw-label text-[11px] text-case-ink-2">Step {n}</p>
      <p className="mt-1 text-[21px] leading-tight font-bold tracking-[-0.02em]">{title}</p>
      <p className="mt-2 text-[16px] leading-relaxed text-case-ink-2">{children}</p>
    </li>
  );
}

function Spot({ label, children }: { label: string; children: ReactNode }) {
  return (
    <li className="dash-rule grid grid-cols-[28px_72px_minmax(0,1fr)] items-start gap-3 py-3 sm:grid-cols-[28px_88px_minmax(0,1fr)]">
      <Tick />
      <span className="tw-label pt-1.5 text-[11px] text-case-ink-2">{label}</span>
      <span className="pt-0.5 text-[16px] leading-snug">{children}</span>
    </li>
  );
}

function Stat({ label, note, value }: { label: string; note: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 border-2 border-case-ink px-4 py-3">
      <div>
        <dt className="tw-label text-[11px] text-case-ink-2">{label}</dt>
        <p className="mt-0.5 text-[15px]">{note}</p>
      </div>
      <dd className="text-[44px] leading-none font-extrabold tracking-[-0.03em] text-stamp">{value}</dd>
    </div>
  );
}

function Proof({ children }: { children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <Tick />
      <p className="pt-0.5 leading-relaxed">{children}</p>
    </li>
  );
}

function Faq({ q, children }: { q: string; children: ReactNode }) {
  return (
    <details className="group py-1">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-[18px] font-semibold [&::-webkit-details-marker]:hidden">
        {q}
        <span aria-hidden className="font-mono text-[22px] text-gold transition-transform group-open:rotate-45">
          +
        </span>
      </summary>
      <p className="max-w-[62ch] pb-5 text-[16px] leading-relaxed text-chalk-dim">{children}</p>
    </details>
  );
}

function Rule({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-4">
      <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-gold text-[15px] font-bold text-case-ink">
        {n}
      </span>
      <div>
        <p className="text-[19px] font-bold">{title}</p>
        <p className="text-chalk-dim">{children}</p>
      </div>
    </li>
  );
}
