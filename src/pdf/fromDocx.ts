import { MAX_PAGES } from '../lib/limits';
import { LoadError } from '../types/pdf';

/**
 * Word files (.docx) become a PDF on the device, then the app works on that
 * PDF as usual. Nothing is sent anywhere.
 *
 * How:
 *  1. docx-preview lays the document out as web pages inside a hidden,
 *     closed-off part of this page (a shadow root), so its styles can't touch
 *     the app. The site's security policy blocks inline styles, so styles are
 *     applied through the CSS object model instead (allowed), and embedded
 *     fonts are not loaded (the browser's own fonts stand in).
 *  2. Each laid-out page is copied into a PDF page: every word is written as
 *     real text at the exact spot and size the browser put it (in the nearest
 *     standard PDF font), with backgrounds, table lines and pictures drawn
 *     under it. Words in other scripts (Hindi, Tamil...) are drawn by the
 *     browser as small pictures, so they look right.
 *  3. A page that runs longer than the paper (Word decides page ends while
 *     typing; the file doesn't always say where) is split between lines.
 *
 * The result looks close to Word's own, not identical: fonts may differ.
 * That doesn't matter for what comes next, because the redacted file is made
 * from the pages as you see them in the app.
 */

type PdfLib = typeof import('@cantoo/pdf-lib');
type PDFPage = import('@cantoo/pdf-lib').PDFPage;
type PDFFont = import('@cantoo/pdf-lib').PDFFont;
type PDFDocument = import('@cantoo/pdf-lib').PDFDocument;

const PX_TO_PT = 0.75;

export async function docxToPdf(bytes: Uint8Array, signal?: AbortSignal): Promise<Uint8Array> {
  const [{ renderAsync }, lib] = await Promise.all([import('docx-preview'), import('@cantoo/pdf-lib')]);
  const host = document.createElement('div');
  // Laid out off screen, at full size (layout needs real sizes).
  Object.assign(host.style, { position: 'fixed', left: '-20000px', top: '0', width: '2000px', pointerEvents: 'none' });
  host.setAttribute('aria-hidden', 'true');
  document.body.appendChild(host);
  const root = host.attachShadow({ mode: 'open' });
  const body = document.createElement('div');
  root.appendChild(body);
  const css: string[] = [];
  try {
    await renderAsync(bytes, body, body, {
      inWrapper: false,
      breakPages: true,
      ignoreLastRenderedPageBreak: false,
      ignoreFonts: true,
      renderHeaders: true,
      renderFooters: true,
      renderFootnotes: true,
      renderEndnotes: true,
      renderComments: false,
      renderChanges: false,
      useBase64URL: true,
      experimental: true,
      h: (el: unknown) => buildNode(el, css),
    } as never);
  } catch (err) {
    host.remove();
    throw new LoadError('docx-unreadable', err instanceof Error ? err.message : String(err));
  }
  let fontsAdded = false;
  try {
    const sheet = new CSSStyleSheet();
    // The browser's own hyphens aren't in the text: a word cut by one would lose its place on the page.
    sheet.replaceSync(`${css.join('\n')}\n* { hyphens: manual !important; -webkit-hyphens: manual !important; }`);
    root.adoptedStyleSheets = [sheet];
    // Office fonts most devices don't have: lay out with a look-alike of the
    // same width family rather than the browser's default (often Times).
    // Font rules only work at the document level, so this sheet is added
    // there and removed when done.
    // Each conversion adds and removes one, so an earlier one being cancelled
    // doesn't take the fonts away from the next while it is being measured.
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, FALLBACK_FONTS];
    fontsAdded = true;
    await waitForImages(root);
    if (signal?.aborted) throw new LoadError('cancelled');

    const pdf = await lib.PDFDocument.create({ updateMetadata: false });
    const fonts = new FontBox(pdf, lib);
    const sections = Array.from(root.querySelectorAll<HTMLElement>('section.docx'));
    if (sections.length === 0) throw new LoadError('docx-unreadable', 'no pages');
    // Too long to open: said now, before every page is copied.
    if (sections.length > MAX_PAGES) throw new LoadError('too-many-pages');
    for (const section of sections) {
      if (signal?.aborted) throw new LoadError('cancelled');
      await copySection(section, pdf, lib, fonts, signal);
    }
    return await pdf.save({ useObjectStreams: false });
  } finally {
    host.remove();
    if (fontsAdded) {
      const sheets = [...document.adoptedStyleSheets];
      sheets.splice(sheets.indexOf(FALLBACK_FONTS), 1);
      document.adoptedStyleSheets = sheets;
    }
  }
}

const SANS = ['Calibri', 'Calibri Light', 'Aptos', 'Aptos Display', 'Segoe UI', 'Arial', 'Verdana', 'Tahoma', 'Trebuchet MS', 'Candara', 'Corbel', 'Century Gothic', 'Helvetica'];
const SERIF = ['Cambria', 'Georgia', 'Garamond', 'Book Antiqua', 'Constantia', 'Times New Roman', 'Palatino Linotype'];
const FALLBACK_FONTS = (() => {
  const sheet = new CSSStyleSheet();
  const rule = (name: string, locals: string[]) =>
    `@font-face { font-family: "${name}"; src: ${[name, ...locals].map((l) => `local("${l}")`).join(', ')}; }`;
  sheet.replaceSync(
    [
      ...SANS.map((f) => rule(f, ['Carlito', 'Arial', 'Helvetica', 'Liberation Sans', 'Arimo', 'Roboto', 'DejaVu Sans'])),
      ...SERIF.map((f) => rule(f, ['Caladea', 'Times New Roman', 'Liberation Serif', 'Tinos', 'Times', 'DejaVu Serif'])),
    ].join('\n'),
  );
  return sheet;
})();

/**
 * docx-preview's element builder, changed for the security policy: style
 * text goes through the CSS object model, and <style> elements are collected
 * into one stylesheet for the shadow root instead of being added to the page.
 */
function buildNode(elem: unknown, css: string[]): Node {
  if (typeof elem === 'string') return document.createTextNode(elem);
  if (elem instanceof Node) return elem;
  const { ns, tagName, className, style, children, ...props } = elem as {
    ns?: string;
    tagName: string;
    className?: string;
    style?: string | Record<string, string>;
    children?: unknown[];
    [k: string]: unknown;
  };
  if (tagName === '#fragment') {
    const f = document.createDocumentFragment();
    children?.forEach((c) => f.appendChild(buildNode(c, css)));
    return f;
  }
  if (tagName === '#comment') return document.createComment(children ? String(children[0]) : '');
  if (tagName === 'style' && !ns) {
    for (const c of children ?? []) css.push(typeof c === 'string' ? c : ((c as Node).textContent ?? ''));
    return document.createComment('style');
  }
  const el = ns ? document.createElementNS(ns, tagName) : document.createElement(tagName);
  if (className) el.setAttribute('class', className);
  if (style) {
    const s = (el as HTMLElement).style;
    if (typeof style === 'string') s.cssText = style;
    else for (const [k, v] of Object.entries(style)) s.setProperty(k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase()), String(v));
  }
  for (const [k, v] of Object.entries(props)) {
    if (k === 'style' || v == null || typeof v === 'function') continue;
    if (k === 'innerHTML' || k === 'outerHTML') continue;
    if (ns) el.setAttribute(k, String(v));
    else (el as unknown as Record<string, unknown>)[k] = v;
  }
  children?.forEach((c) => el.appendChild(buildNode(c, css)));
  return el;
}

async function waitForImages(root: ShadowRoot) {
  const imgs = Array.from(root.querySelectorAll('img'));
  await Promise.all(imgs.map((img) => (img.complete ? Promise.resolve() : img.decode().catch(() => undefined))));
}

/** The nearest standard PDF font for a CSS font, plus a check that it can write a word. */
class FontBox {
  private cache = new Map<string, Promise<PDFFont>>();
  private pdf: PDFDocument;
  private lib: PdfLib;
  constructor(pdf: PDFDocument, lib: PdfLib) {
    this.pdf = pdf;
    this.lib = lib;
  }
  get(style: CSSStyleDeclaration): Promise<PDFFont> {
    const F = this.lib.StandardFonts;
    // The first font named decides; generic names only if nothing else.
    const family = style.fontFamily.split(',')[0].replace(/["']/g, '').trim().toLowerCase();
    const bold = parseInt(style.fontWeight, 10) >= 600 || style.fontWeight === 'bold';
    const italic = style.fontStyle === 'italic' || style.fontStyle === 'oblique';
    let name: string;
    if (/mono|courier|consol/.test(family)) name = bold ? (italic ? F.CourierBoldOblique : F.CourierBold) : italic ? F.CourierOblique : F.Courier;
    else if (/times|serif|cambria|georgia|garamond|book|roman/.test(family) && !/sans/.test(family))
      name = bold ? (italic ? F.TimesRomanBoldItalic : F.TimesRomanBold) : italic ? F.TimesRomanItalic : F.TimesRoman;
    else name = bold ? (italic ? F.HelveticaBoldOblique : F.HelveticaBold) : italic ? F.HelveticaOblique : F.Helvetica;
    let f = this.cache.get(name);
    if (!f) {
      f = this.pdf.embedFont(name);
      this.cache.set(name, f);
    }
    return f;
  }
}

const charsets = new WeakMap<PDFFont, Set<number>>();
/** Standard PDF fonts only have Western letters; anything else would print as "?". */
function canWrite(font: PDFFont, text: string): boolean {
  let set = charsets.get(font);
  if (!set) {
    set = new Set(font.getCharacterSet());
    charsets.set(font, set);
  }
  for (const ch of text) if (!set.has(ch.codePointAt(0)!)) return false;
  return true;
}

function parseColor(c: string): [number, number, number, number] | null {
  const m = c.match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const parts = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
  const a = parts.length > 3 ? parts[3] : 1;
  return [parts[0] / 255, parts[1] / 255, parts[2] / 255, a];
}

/**
 * Where a word is drawn: one box, or one for each line when it is cut in two
 * (after its own hyphen, or a web address too long for the line).
 */
function linesOf(word: Range, text: string): { text: string; rect: DOMRect }[] {
  const rects = Array.from(word.getClientRects()).filter((r) => r.width > 0);
  if (rects.length <= 1) return rects.map((rect) => ({ text, rect }));
  const node = word.startContainer;
  const from = word.startOffset;
  const letter = document.createRange();
  const parts = rects.map((rect) => ({ text: '', rect }));
  for (let i = 0; i < text.length; i++) {
    letter.setStart(node, from + i);
    letter.setEnd(node, from + i + 1);
    const at = letter.getBoundingClientRect();
    const middle = at.top + at.height / 2;
    const part = parts.find((p) => middle >= p.rect.top && middle <= p.rect.bottom) ?? parts[parts.length - 1];
    part.text += text[i];
  }
  return parts.filter((p) => p.text);
}

const measure = document.createElement('canvas').getContext('2d')!;

/** One laid-out page (or more, if it ran long) into the PDF. */
async function copySection(section: HTMLElement, pdf: PDFDocument, lib: PdfLib, fonts: FontBox, signal?: AbortSignal) {
  const box = section.getBoundingClientRect();
  const cs = getComputedStyle(section);
  const padTop = parseFloat(cs.paddingTop) || 0;
  const padBottom = parseFloat(cs.paddingBottom) || 0;
  // The paper height Word asked for; the laid-out section may be taller.
  const paperH = parseFloat(cs.minHeight) || box.height;
  const W = box.width;
  const contentH = paperH - padTop - padBottom;

  // Collect what to draw, in the section's own pixels.
  type Word = { text: string; x: number; y: number; w: number; h: number; style: CSSStyleDeclaration };
  const words: Word[] = [];
  const walker = document.createTreeWalker(section, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = n.textContent ?? '';
    const parent = n.parentElement;
    if (!parent || !text.trim()) continue;
    const style = getComputedStyle(parent);
    if (style.visibility === 'hidden' || style.display === 'none') continue;
    for (const m of text.matchAll(/\S+/g)) {
      range.setStart(n, m.index);
      range.setEnd(n, m.index + m[0].length);
      for (const { text: part, rect: r } of linesOf(range, m[0])) {
        words.push({ text: part, x: r.left - box.left, y: r.top - box.top, w: r.width, h: r.height, style });
      }
    }
  }
  type Fill = { x: number; y: number; w: number; h: number; color: [number, number, number, number] };
  const fills: Fill[] = [];
  const lines: { x1: number; y1: number; x2: number; y2: number; width: number; color: [number, number, number, number] }[] = [];
  const pictures: { el: HTMLImageElement; x: number; y: number; w: number; h: number }[] = [];
  for (const el of Array.from(section.querySelectorAll<HTMLElement>('*'))) {
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden') continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    const x = r.left - box.left;
    const y = r.top - box.top;
    const bg = parseColor(s.backgroundColor);
    if (bg && bg[3] > 0.05 && !(bg[0] > 0.99 && bg[1] > 0.99 && bg[2] > 0.99)) fills.push({ x, y, w: r.width, h: r.height, color: bg });
    for (const [side, x1, y1, x2, y2] of [
      ['Top', x, y, x + r.width, y],
      ['Bottom', x, y + r.height, x + r.width, y + r.height],
      ['Left', x, y, x, y + r.height],
      ['Right', x + r.width, y, x + r.width, y + r.height],
    ] as const) {
      const width = parseFloat(s.getPropertyValue(`border-${side.toLowerCase()}-width`));
      const bstyle = s.getPropertyValue(`border-${side.toLowerCase()}-style`);
      const color = parseColor(s.getPropertyValue(`border-${side.toLowerCase()}-color`));
      if (width > 0 && bstyle !== 'none' && bstyle !== 'hidden' && color && color[3] > 0.05) lines.push({ x1, y1, x2, y2, width, color });
    }
    if (el instanceof HTMLImageElement && el.naturalWidth > 0) pictures.push({ el, x, y, w: r.width, h: r.height });
  }

  // Where to cut a long section: at the paper height, moved up to the gap
  // above any line the cut would go through.
  const cuts: number[] = [padTop];
  const end = Math.max(box.height - padBottom, padTop + 1);
  while (cuts[cuts.length - 1] + contentH < end - 1) {
    const start = cuts[cuts.length - 1];
    let cut = start + contentH;
    for (const w of words) if (w.y < cut && w.y + w.h > cut && w.y > start + 4) cut = Math.min(cut, w.y);
    cuts.push(cut);
  }
  cuts.push(end);

  const embedded = new Map<HTMLImageElement, Promise<import('@cantoo/pdf-lib').PDFImage | null>>();
  const embedPicture = (img: HTMLImageElement) => {
    let p = embedded.get(img);
    if (!p) {
      p = (async () => {
        try {
          const c = document.createElement('canvas');
          c.width = img.naturalWidth;
          c.height = img.naturalHeight;
          const ctx = c.getContext('2d')!;
          ctx.drawImage(img, 0, 0);
          const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/png'));
          c.width = 0;
          c.height = 0;
          return blob ? await pdf.embedPng(new Uint8Array(await blob.arrayBuffer())) : null;
        } catch {
          return null;
        }
      })();
      embedded.set(img, p);
    }
    return p;
  };

  if (pdf.getPageCount() + cuts.length - 1 > MAX_PAGES) throw new LoadError('too-many-pages');
  for (let i = 0; i + 1 < cuts.length; i++) {
    if (signal?.aborted) throw new LoadError('cancelled');
    const from = cuts[i];
    const to = cuts[i + 1];
    const page = pdf.addPage([W * PX_TO_PT, paperH * PX_TO_PT]);
    const H = paperH;
    const first = i === 0;
    const last = i + 2 === cuts.length;
    // Content of this slice is placed below the top margin; the first slice
    // also keeps the header area, the last one the footer area.
    const shift = padTop - from;
    const visibleTop = first ? 0 : padTop;
    const visibleBottom = last ? H : padTop + (to - from);
    const inSlice = (y: number, h: number) => y + shift + h > visibleTop && y + shift < visibleBottom;
    const toPdfY = (y: number, h: number) => (H - (y + shift) - h) * PX_TO_PT;

    clipTo(page, lib, 0, (H - visibleBottom) * PX_TO_PT, W * PX_TO_PT, (visibleBottom - visibleTop) * PX_TO_PT);
    for (const f of fills) {
      if (!inSlice(f.y, f.h)) continue;
      page.drawRectangle({ x: f.x * PX_TO_PT, y: toPdfY(f.y, f.h), width: f.w * PX_TO_PT, height: f.h * PX_TO_PT, color: lib.rgb(f.color[0], f.color[1], f.color[2]), opacity: f.color[3] });
    }
    for (const p of pictures) {
      if (!inSlice(p.y, p.h)) continue;
      const img = await embedPicture(p.el);
      if (img) page.drawImage(img, { x: p.x * PX_TO_PT, y: toPdfY(p.y, p.h), width: p.w * PX_TO_PT, height: p.h * PX_TO_PT });
    }
    for (const l of lines) {
      const top = Math.min(l.y1, l.y2);
      if (!inSlice(top, Math.abs(l.y2 - l.y1))) continue;
      page.drawLine({
        start: { x: l.x1 * PX_TO_PT, y: (H - (l.y1 + shift)) * PX_TO_PT },
        end: { x: l.x2 * PX_TO_PT, y: (H - (l.y2 + shift)) * PX_TO_PT },
        thickness: Math.max(0.5, l.width * PX_TO_PT),
        color: lib.rgb(l.color[0], l.color[1], l.color[2]),
      });
    }
    for (const w of words) {
      // A word belongs to the slice its top is in (the header goes with the
      // first slice, the footer with the last).
      if (!first && w.y < from - 1) continue;
      if (!last && w.y >= to) continue;
      const font = await fonts.get(w.style);
      const color = parseColor(w.style.color) ?? [0, 0, 0, 1];
      const sizePx = parseFloat(w.style.fontSize) || 14;
      measure.font = `${w.style.fontStyle} ${w.style.fontWeight} ${sizePx}px ${w.style.fontFamily}`;
      const metrics = measure.measureText(w.text);
      const ascent = metrics.fontBoundingBoxAscent || sizePx * 0.8;
      const descent = metrics.fontBoundingBoxDescent || sizePx * 0.2;
      const baseline = w.y + (w.h - ascent - descent) / 2 + ascent; // px from section top
      if (canWrite(font, w.text)) {
        let size = sizePx * PX_TO_PT;
        const natural = font.widthOfTextAtSize(w.text, size);
        const target = w.w * PX_TO_PT;
        if (natural > target * 1.02) size *= target / natural;
        page.drawText(w.text, { x: w.x * PX_TO_PT, y: (H - (baseline + shift)) * PX_TO_PT, size, font, color: lib.rgb(color[0], color[1], color[2]) });
      } else {
        const img = await wordPicture(w.text, measure.font, w.style.color, w.w, w.h, ascent, descent, pdf);
        if (img) page.drawImage(img, { x: w.x * PX_TO_PT, y: toPdfY(w.y, w.h), width: w.w * PX_TO_PT, height: w.h * PX_TO_PT });
      }
      if (/underline/.test(w.style.textDecorationLine)) {
        const uy = (H - (baseline + shift + Math.max(1, sizePx * 0.1))) * PX_TO_PT;
        page.drawLine({ start: { x: w.x * PX_TO_PT, y: uy }, end: { x: (w.x + w.w) * PX_TO_PT, y: uy }, thickness: Math.max(0.5, sizePx * 0.05), color: lib.rgb(color[0], color[1], color[2]) });
      }
    }
    page.pushOperators(lib.popGraphicsState());
  }
}

function clipTo(page: PDFPage, lib: PdfLib, x: number, y: number, w: number, h: number) {
  page.pushOperators(lib.pushGraphicsState(), lib.rectangle(x, y, w, h), lib.clip(), lib.endPath());
}

/** A word the standard PDF fonts can't write (another script), drawn by the browser. */
async function wordPicture(text: string, font: string, color: string, w: number, h: number, ascent: number, descent: number, pdf: PDFDocument) {
  const scale = 3;
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w * scale));
  c.height = Math.max(1, Math.ceil(h * scale));
  const ctx = c.getContext('2d')!;
  ctx.scale(scale, scale);
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, 0, (h - ascent - descent) / 2 + ascent);
  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/png'));
  c.width = 0;
  c.height = 0;
  return blob ? pdf.embedPng(new Uint8Array(await blob.arrayBuffer())) : null;
}
