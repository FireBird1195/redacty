import { useRef, type CSSProperties, type ReactNode } from 'react';
import { BRAND, contactHref } from '../../brand';
import { LogoChip } from '../brand/Wordmark';
import { CookieNote } from './CookieNote';
import { PaperClip, Sheet, Stamp, Sticky, Tag } from './caseKit';
import { useSeen } from './useSeen';
import {
  FakeBoxDrawing,
  LocalFlowDrawing,
  RealBoxDrawing,
  StepDoneDrawing,
  StepOpenDrawing,
  StepTapDrawing,
  UploadFlowDrawing,
  UseIcon,
} from './Illustrations';

export type InfoPage = 'privacy' | 'policy' | 'licences';
export type SampleKind = 'payslip' | 'statement';

interface Props {
  onFile: (files: File[]) => void;
  onSample: (kind: SampleKind) => void;
  sampleError: boolean;
  onInfo: (page: InfoPage) => void;
}

const SLIDES = 4;

/**
 * The landing page: a case file on a dark desk, told like a short pitch deck.
 *   Top:  one thing to do, open a PDF.
 *   01    the problem (fake black boxes)
 *   02    how it works, in three pictures
 *   03    why it's safe (your file stays home, and the export is checked)
 *   04    who it's for, and what it spots
 *   Then: questions, and who made it.
 * Written for everyone from a first-time renter to a retired parent: plain
 * words, one idea per block, every claim true of the app.
 */
export function Home({ onFile, onSample, sampleError, onInfo }: Props) {
  const input = useRef<HTMLInputElement>(null);

  return (
    <div className="on-dark flex-1 bg-night bg-[radial-gradient(ellipse_at_top,#2f2925,transparent_60%)] text-chalk">
      <TopBar onInfo={onInfo} />

      <main>
        {/* ── The one action ─────────────────────────────────────────── */}
        <section aria-labelledby="hero-title" className="mx-auto max-w-3xl px-5 pt-6 pb-16 text-center sm:px-8 sm:pt-12 sm:pb-24">
          <p className="tw-label text-gold">Free · No sign-up · Nothing stored</p>
          <h1 id="hero-title" className="mt-4 text-[44px] leading-[0.98] font-extrabold tracking-[-0.025em] sm:text-[72px]">
            Share what's needed. <br className="sm:hidden" />
            Nothing more.
          </h1>
          <p className="mx-auto mt-5 max-w-[40ch] text-[18px] leading-relaxed text-chalk/85 sm:text-[20px]">
            Hide your private details before you share. Your file never leaves your device.
          </p>

          <div className="relative mx-auto mt-9 max-w-xl text-left sm:mt-11">
            <PaperClip className="absolute -top-5 right-8 z-10 h-14 w-5" />
            {/* A folder tab on the case file, saying where the file stays. */}
            <p className="absolute -top-7 left-5 z-10 inline-flex items-center gap-2 rounded-t-lg bg-manila px-3.5 pt-1.5 pb-2 text-[14px] font-semibold text-case-ink sm:left-6">
              <span aria-hidden className="size-2 rounded-full bg-teal" />
              Stays on your device
            </p>
            <div className="rounded-xl bg-manila p-3 shadow-[0_24px_60px_rgb(0_0_0/0.45)] transition-transform duration-200 ease-out has-[button:hover]:-translate-y-1 sm:p-4">
              <button
                type="button"
                onClick={() => input.current?.click()}
                className="drop-target group flex w-full flex-col items-center gap-4 rounded-lg border-2 border-dashed border-case-ink/30 bg-cream px-6 py-8 text-case-ink transition-[border-color,transform] duration-200 hover:border-case-ink/60 sm:py-10"
              >
                <DocIcon />
                <span className="text-[22px] leading-tight font-extrabold tracking-[-0.012em] sm:text-[24px]">
                  <span className="hidden sm:inline">Drop a file</span>
                  <span className="sm:hidden">Pick a file</span>
                </span>
                <span className="inline-flex h-14 items-center gap-3 rounded-lg bg-case-ink px-8 text-[19px] font-bold text-cream shadow-[0_4px_0_#000] group-hover:-translate-y-0.5 group-active:translate-y-0.5 group-active:shadow-[0_1px_0_#000]">
                  Choose file
                </span>
                <span data-testid="accepted-formats" className="text-[14px] leading-snug text-case-ink/70">
                  PDF, Word (.docx), JPG, PNG or HEIC
                </span>
              </button>
            </div>
            <input
              ref={input}
              type="file"
              accept="application/pdf,.pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.docx,image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif"
              multiple
              className="sr-only"
              aria-label="Choose a PDF, Word file or photos"
              data-testid="file-input"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                if (files.length) onFile(files);
                e.target.value = '';
              }}
            />
          </div>

          <p className="mt-6 text-[16px] text-chalk/85">
            Just looking? Try a{' '}
            <button type="button" onClick={() => onSample('payslip')} className="font-semibold text-chalk underline decoration-gold decoration-2 underline-offset-4 hover:text-gold">
              sample payslip
            </button>{' '}
            or{' '}
            <button type="button" onClick={() => onSample('statement')} className="font-semibold text-chalk underline decoration-gold decoration-2 underline-offset-4 hover:text-gold">
              bank statement
            </button>
            . Everything on them is made up.
          </p>
          {sampleError && (
            <p role="alert" className="mt-2 font-semibold text-[#ff8a80]">
              The sample didn't load. Check your connection and try again.
            </p>
          )}
        </section>

        <div className="mx-auto max-w-5xl space-y-10 px-4 pb-16 sm:space-y-14 sm:px-8 sm:pb-24">
          {/* ── 01 The problem ─────────────────────────────────────────── */}
          <Slide n={1} tag="The problem" title="A black box isn't always a black box">
            <p className="max-w-[56ch] text-[17px] leading-relaxed text-case-ink-2">
              Many apps just lay a black shape on top of your document. Your confidential info sits right underneath, and anyone can
              copy it out.
            </p>
            <div className="mt-6 grid grid-cols-2 gap-3 sm:mt-7 sm:gap-5">
              <Compare verdict="bad" title="Most tools" line="The box sits on top. Lift it, and it's all still there.">
                <FakeBoxDrawing className="anim-lift mx-auto h-28 sm:h-44" />
              </Compare>
              <Compare verdict="good" title={BRAND.name} line="The black is burned into the page. Nothing is left under it.">
                <RealBoxDrawing className="mx-auto h-28 sm:h-44" />
              </Compare>
            </div>
          </Slide>

          {/* ── 02 How it works ────────────────────────────────────────── */}
          <Slide n={2} tag="How it works" title="Three steps. That's the whole thing." id="how">
            <ol className="mt-6 grid gap-6 sm:grid-cols-3 sm:gap-5">
              <Step n={1} title="Open your file" art={<StepOpenDrawing className="h-24 sm:h-28" />}>
                It opens right here, in this browser tab.
              </Step>
              <Step n={2} title="Tap what to hide" art={<StepTapDrawing className="anim-tap h-24 sm:h-28" />}>
                We highlight personal details in yellow. One tap turns them black.
              </Step>
              <Step n={3} title="Save the clean copy" art={<StepDoneDrawing className="h-24 sm:h-28" />}>
                We check the new file, then you download it.
              </Step>
            </ol>
          </Slide>

          {/* ── 03 Why it's safe ───────────────────────────────────────── */}
          <Slide n={3} tag="Why it's safe" title="Your file stays home">
            <div className="mt-6 grid gap-6 md:grid-cols-2">
              <div className="space-y-4">
                <Flow label="Most online tools" tone="bad" caption="Your file is sent to their computer. Who keeps a copy?">
                  <UploadFlowDrawing className="h-24" />
                </Flow>
                <Flow label={BRAND.name} tone="good" caption="Everything happens on your own device. There's no server to send it to.">
                  <LocalFlowDrawing className="h-24" />
                </Flow>
              </div>
              <Receipt />
            </div>
            <p className="mt-6 text-[15px] text-case-ink-2">
              Want to check for yourself?{' '}
              <button type="button" onClick={() => onInfo('privacy')} className="font-semibold text-case-ink underline underline-offset-4">
                See how privacy works
              </button>
            </p>
          </Slide>

          {/* ── 04 Who it's for ────────────────────────────────────────── */}
          <Slide n={4} tag="Who it's for" title="Anyone who's been asked for “just a copy”">
            <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
              <Persona icon="home" title="Renting a flat">Send ID proof without your whole life story.</Persona>
              <Persona icon="loan" title="Getting a loan">Share statements, hide what they don't need.</Persona>
              <Persona icon="job" title="Starting a job">HR wants proof, not your bank balance.</Persona>
              <Persona icon="tax" title="Doing your taxes">Send the CA what's needed. Black out the rest.</Persona>
            </ul>
            <div className="mt-7 border-t-2 border-case-ink pt-5">
              <p className="tw-label text-[11px] text-case-ink-2">It spots these for you</p>
              <ul className="mt-3 flex flex-wrap gap-2">
                {['PAN', 'Aadhaar', 'Bank account', 'Card number', 'UPI ID', 'Phone', 'Email', 'Name and birthday', 'Address', 'Passport', 'QR codes', 'Photos'].map((c) => (
                  <li key={c} className="rounded-sm border border-dashed border-[#9a7a00] bg-sticky/60 px-2.5 py-1 text-[14px] font-semibold">
                    {c}
                  </li>
                ))}
              </ul>
              <Sticky className="mt-5 inline-block -rotate-1">It suggests, you decide. And it can miss things, so give every page a quick look.</Sticky>
            </div>
          </Slide>
        </div>

        {/* ── Questions ───────────────────────────────────────────────── */}
        <section id="faq" aria-labelledby="faq-title" className="mx-auto max-w-3xl scroll-mt-6 px-5 pb-16 sm:px-8 sm:pb-24">
          <p className="tw-label text-gold">Case notes</p>
          <h2 id="faq-title" className="mt-2 text-[32px] leading-tight font-extrabold tracking-[-0.012em] sm:text-[44px]">
            Questions, answered
          </h2>
          <div className="mt-6 divide-y divide-chalk/15 border-y border-chalk/15">
            <Faq q="Which files can I open?">
              PDFs, Word files (.docx) and photos (JPG, PNG, WebP or HEIC from an iPhone). Photos and Word files are turned into a
              PDF on your device first, so you always get back a redacted PDF.
              <br />
              <br />
              Pick several photos at once, like the front and back of a card, and they become one file with a page each. The
              photo's location and camera details are left out. Word files may look a little different from Word: fonts can
              change, and comments, tracked changes and hidden text are left out. Old .doc files: save them as .docx or PDF
              first.
            </Faq>
            <Faq q="Does my file get uploaded anywhere?">
              No. Your browser opens it, right here. There's no {BRAND.name} server to send it to, so your file never travels.
            </Faq>
            <Faq q="Can someone remove the black box later?">
              No. Each page is turned into a picture with the black painted in, so there's nothing underneath to recover.
            </Faq>
            <Faq q="Do I need to sign up or pay?">No. It's free, with no account and no watermark.</Faq>
            <Faq q="Does it work on my phone?">Yes. Tap "Choose file", pick a PDF, Word file or photo, tap the yellow bits, then save. Very large files are happier on a laptop.</Faq>
            <Faq q="Will it find everything by itself?">
              Not always. It spots the usual details and asks you first. Signatures, handwriting and odd layouts may need you to
              draw a box yourself.
            </Faq>
            <Faq q="My PDF has a password. What now?">
              Type it in when asked. It's used only to open the file on your device. The clean copy won't have a password, so
              share it with care.
            </Faq>
          </div>
        </section>
      </main>

      <Footer onInfo={onInfo} />
      <CookieNote />
    </div>
  );
}

function TopBar({ onInfo }: { onInfo: (p: InfoPage) => void }) {
  return (
    <header className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-5 sm:px-8">
      <LogoChip />
      <nav aria-label="Main" className="flex items-center gap-1 text-[15px] sm:gap-2">
        <a href="#how" className="hidden rounded px-2.5 py-1.5 text-chalk/80 hover:text-chalk md:inline">
          How it works
        </a>
        <a href="#faq" className="hidden rounded px-2.5 py-1.5 text-chalk/80 hover:text-chalk md:inline">
          FAQ
        </a>
        <button type="button" onClick={() => onInfo('privacy')} className="hidden rounded px-2.5 py-1.5 text-chalk/80 hover:text-chalk sm:inline">
          Privacy
        </button>
        {BRAND.coffee && (
          <a
            href={BRAND.coffee}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Buy me a coffee (opens in a new tab)"
            title="Buy me a coffee"
            data-testid="coffee-link"
            className="inline-flex size-9 items-center justify-center rounded-md text-chalk/80 hover:text-gold"
          >
            <CoffeeIcon className="size-[22px]" />
          </a>
        )}
        <LinkedInLink className="size-9 text-chalk/80 hover:text-gold" />
        <a
          href={contactHref()}
          aria-label="Contact me"
          title="Contact me"
          className="inline-flex size-9 items-center justify-center rounded-md text-chalk/80 hover:text-gold"
        >
          <MailIcon className="size-[22px]" />
        </a>
      </nav>
    </header>
  );
}

function Footer({ onInfo }: { onInfo: (p: InfoPage) => void }) {
  const small = 'text-chalk/75 underline-offset-4 hover:text-chalk hover:underline';
  return (
    <footer className="border-t border-chalk/15">
      <div className="mx-auto flex max-w-5xl flex-col items-start gap-8 px-5 py-12 sm:px-8 md:flex-row md:items-end md:justify-between">
        <div>
          <LogoChip />
          <p className="mt-5 text-[20px] leading-snug font-bold">Cooked up by {BRAND.maker}.</p>
          <p className="mt-1 max-w-[34ch] text-[17px] leading-snug text-chalk/80">No servers were harmed (or used) in the making of this site.</p>
          <div className="mt-5 flex items-center gap-3">
            <a
              href={contactHref()}
              aria-label="Contact me"
              title={`Contact me: ${BRAND.contactEmail}`}
              className="inline-flex size-12 items-center justify-center rounded-lg border border-chalk/40 text-chalk hover:border-gold hover:text-gold"
            >
              <MailIcon className="size-[22px]" />
            </a>
            <LinkedInLink className="size-12 rounded-lg border border-chalk/40 text-chalk hover:border-gold hover:text-gold" />
          </div>
        </div>
        <nav aria-label="Small print" className="flex flex-wrap gap-x-5 gap-y-2 text-[14px]">
          <button type="button" onClick={() => onInfo('privacy')} className={small}>How privacy works</button>
          <button type="button" onClick={() => onInfo('policy')} className={small}>Privacy policy</button>
          <button type="button" onClick={() => onInfo('licences')} className={small}>Credits</button>
        </nav>
      </div>
    </footer>
  );
}

/** A cup with a wisp of steam, drawn like the mail icon. */
function CoffeeIcon({ className }: { className: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 10h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5v-5z" />
      <path d="M17 11h1.5a2.5 2.5 0 0 1 0 5H17" />
      <path d="M8 3.5c-.6.8-.6 1.7 0 2.5M12 3.5c-.6.8-.6 1.7 0 2.5" />
    </svg>
  );
}

function MailIcon({ className }: { className: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3 7l9 6 9-6" />
    </svg>
  );
}

function DocIcon() {
  return (
    <svg aria-hidden viewBox="0 0 64 72" className="h-16 w-14">
      <path d="M8 4h34l14 14v50H8z" fill="#fff" stroke="#1d1a17" strokeWidth="3" strokeLinejoin="round" />
      <path d="M42 4v14h14" fill="none" stroke="#1d1a17" strokeWidth="3" strokeLinejoin="round" />
      <rect x="16" y="28" width="32" height="4" fill="#cfc5b3" />
      <rect className="doc-bar" x="16" y="38" width="22" height="7" fill="#000" />
      <rect x="16" y="51" width="28" height="4" fill="#cfc5b3" />
    </svg>
  );
}

function Slide({ n, tag, title, id, children }: { n: number; tag: string; title: string; id?: string; children: ReactNode }) {
  const titleId = `slide-${n}`;
  return (
    <Sheet id={id} labelledBy={titleId} className="scroll-mt-6">
      <div className="flex items-start justify-between gap-4">
        <Tag>
          {String(n).padStart(2, '0')} · {tag}
        </Tag>
        <span aria-hidden className="tw-label text-[11px] text-case-ink-2">
          {n} / {SLIDES}
        </span>
      </div>
      <h2 id={titleId} className="mt-4 max-w-[22ch] text-[28px] leading-[1.08] font-extrabold tracking-[-0.012em] sm:text-[38px]">
        {title}
      </h2>
      <div className="mt-3">{children}</div>
    </Sheet>
  );
}

function Compare({ verdict, title, line, children }: { verdict: 'good' | 'bad'; title: string; line: string; children: ReactNode }) {
  const good = verdict === 'good';
  return (
    <figure className={`relative rounded-lg border-2 p-3 sm:p-4 ${good ? 'border-teal bg-teal/5' : 'border-stamp/50 bg-stamp/5'}`}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-[16px] font-bold sm:text-[18px]">{title}</p>
        <Stamp className={`hidden text-[12px] sm:inline-block ${good ? 'rotate-[4deg] !text-teal' : '-rotate-[4deg]'}`}>{good ? 'Gone for good' : 'Still readable'}</Stamp>
      </div>
      {children}
      <figcaption className="mt-2 text-[14px] leading-snug sm:text-[16px]">{line}</figcaption>
    </figure>
  );
}

function Step({ n, title, art, children }: { n: number; title: string; art: ReactNode; children: ReactNode }) {
  return (
    <li className="grid grid-cols-[96px_minmax(0,1fr)] items-center gap-4 sm:block">
      <div className="flex justify-center rounded-lg bg-manila/50 py-3 sm:py-4">{art}</div>
      <div className="sm:mt-4">
        <p className="tw-label text-[11px] text-stamp">Step {n}</p>
        <p className="mt-1 text-[20px] leading-tight font-bold">{title}</p>
        <p className="mt-1 text-[16px] leading-snug text-case-ink-2">{children}</p>
      </div>
    </li>
  );
}

function Flow({ label, tone, caption, children }: { label: string; tone: 'good' | 'bad'; caption: string; children: ReactNode }) {
  return (
    <figure className={`rounded-lg border-2 p-4 ${tone === 'good' ? 'border-teal bg-teal/5' : 'border-stamp/50 bg-stamp/5'}`}>
      <p className="text-[17px] font-bold">{label}</p>
      <div className="mt-1">{children}</div>
      <figcaption className="text-[15px] leading-snug text-case-ink-2">{caption}</figcaption>
    </figure>
  );
}

/** What the verification report checks, as a till receipt. */
function Receipt() {
  const checks = ['Opens like a normal PDF', 'Same number of pages', 'Pages are the right size', 'No hidden text', 'No author or dates', 'No attachments or links'];
  // Labour illusion: the checks tick off one by one when the receipt scrolls
  // into view, then the stamp lands. Shown all at once with reduced motion.
  const [ref, seen] = useSeen<HTMLDivElement>();
  return (
    // The stamp sits outside the torn-edge clip, so its edges aren't cut off.
    <div ref={ref} className={`reveal relative ${seen ? 'seen' : ''}`}>
      <figure className="receipt relative rotate-[0.6deg] bg-white px-5 pt-9 pb-8 font-mono text-[14px] text-case-ink shadow-[0_8px_20px_rgb(0_0_0/0.18)]">
        <figcaption className="text-center text-[13px] font-bold tracking-[0.16em] uppercase">Checked before you download</figcaption>
        <p className="mt-1 text-center text-[12px] text-case-ink-2">Every file. Every time.</p>
        <ul className="mt-4 space-y-2 border-y border-dashed border-case-ink/40 py-3">
          {checks.map((c, i) => (
            <li key={c} className="flex items-start justify-between gap-3">
              <span>{c}</span>
              <span className="on-view font-bold text-teal" style={{ '--i': i } as CSSProperties}>
                OK
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-3 flex justify-between font-bold">
          <span>TOTAL</span>
          <span className="on-view" style={{ '--i': checks.length } as CSSProperties}>
            6 / 6
          </span>
        </p>
      </figure>
      <Stamp className="on-view-stamp absolute -top-1 right-2 text-[15px] !text-teal">Passed</Stamp>
    </div>
  );
}

function Persona({ icon, title, children }: { icon: 'loan' | 'home' | 'job' | 'tax'; title: string; children: ReactNode }) {
  return (
    <li className="rounded-lg border-2 border-case-ink/80 bg-white/60 p-3 sm:p-4">
      <UseIcon name={icon} className="size-9" />
      <p className="mt-2 text-[17px] leading-tight font-bold">{title}</p>
      <p className="mt-1 text-[14px] leading-snug text-case-ink-2 sm:text-[15px]">{children}</p>
    </li>
  );
}

function Faq({ q, children }: { q: string; children: ReactNode }) {
  return (
    <details className="group">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-[17px] font-semibold sm:text-[18px] [&::-webkit-details-marker]:hidden">
        {q}
        <span aria-hidden className="font-mono text-[22px] text-gold transition-transform group-open:rotate-45">
          +
        </span>
      </summary>
      <p className="max-w-[62ch] pb-5 text-[16px] leading-relaxed text-chalk/80">{children}</p>
    </details>
  );
}

/** The maker's LinkedIn profile, as an icon. Opens in a new tab and sends nothing. */
function LinkedInLink({ className = '' }: { className?: string }) {
  return (
    <a
      href={BRAND.linkedin}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${BRAND.maker} on LinkedIn (opens in a new tab)`}
      title="LinkedIn"
      className={`inline-flex shrink-0 items-center justify-center ${className}`}
    >
      <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="currentColor">
        <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 1 1 0-4.125 2.062 2.062 0 0 1 0 4.125zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
      </svg>
    </a>
  );
}
