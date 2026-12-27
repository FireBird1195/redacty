import { openPdf } from '../pdf/load';
import type { ExportPage, VerificationCheck, VerificationResult } from '../types/export';
import type { LoadError, PageInfo } from '../types/pdf';

/**
 * Independent checks on the finished file. "Export succeeded" is not proof
 * that redaction worked, so we reopen the output as a stranger would and
 * inspect it.
 */
const FORBIDDEN_STRUCTURES: [string, string][] = [
  ['/Annots', 'annotations'],
  ['/AcroForm', 'form fields'],
  ['/JavaScript', 'JavaScript'],
  ['/JS', 'JavaScript'],
  ['/EmbeddedFile', 'attachments'],
  ['/Outlines', 'bookmarks'],
  ['/Metadata', 'XMP metadata'],
  ['/OpenAction', 'automatic actions'],
  ['/Font', 'fonts (text)'],
  ['/ObjStm', 'compressed object streams (could hide any of the above)'],
  ['/XFA', 'form fields'],
  ['/RichMedia', 'embedded media'],
  ['/Launch', 'actions'],
  ['/URI', 'links'],
  ['/GoToR', 'links'],
  ['/SubmitForm', 'form actions'],
];

/**
 * Removes the contents of every stream...endstream block (image data). The
 * end marker needn't follow a line break; if image bytes happen to contain
 * "endstream", the rest is scanned as structure, which can only make the
 * check stricter, never looser.
 */
export function withoutStreams(raw: string): string {
  return raw.replace(/stream\r?\n[\s\S]*?endstream/g, 'stream endstream');
}

/** Turns escaped name characters back into letters (/J#53 is /JS), so they can't hide a key. */
export function decodeNames(raw: string): string {
  return raw.replace(/#([0-9A-Fa-f]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
}

const ALLOWED_INFO_KEYS = new Set(['Producer']);

/** Opened without the password, it must refuse, and nothing in it may be readable. */
async function checkLock(bytes: Uint8Array, raw: string, signal?: AbortSignal): Promise<VerificationCheck> {
  let refused = false;
  try {
    await (await openPdf(bytes, { fileName: 'output.pdf', signal, maxBytes: Infinity })).close();
  } catch (err) {
    refused = (err as LoadError).kind === 'password-required';
  }
  const strong = /\/CFM\s*\/AESV3/.test(raw);
  const bare = /stream\r?\n\xff\xd8\xff/.test(raw); // a JPEG anyone could lift out
  const passed = refused && strong && !bare;
  return { id: 'password', label: "It can't be opened without the password", passed, detail: passed ? undefined : 'The lock did not hold' };
}

/** `password`: the file was locked with it, and must need it. */
export async function verifyOutput(bytes: Uint8Array, pages: ExportPage[], sourcePages: PageInfo[], signal?: AbortSignal, password?: string): Promise<VerificationResult> {
  const checks: VerificationCheck[] = [];
  const stopIfCancelled = () => {
    if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError');
  };
  let opened;
  try {
    opened = await openPdf(bytes, { fileName: 'output.pdf', signal, maxBytes: Infinity, password });
    checks.push({ id: 'opens', label: 'The redacted PDF opens correctly', passed: true });
  } catch (err) {
    stopIfCancelled(); // a cancel is a cancel, not a failed check
    checks.push({ id: 'opens', label: 'The redacted PDF opens correctly', passed: false, detail: String(err) });
    return { passed: false, checks };
  }

  try {
    const whole = new TextDecoder('latin1').decode(bytes);
    if (password !== undefined) {
      checks.push(await checkLock(bytes, whole, signal));
      stopIfCancelled();
    }
    const proxy = opened.proxy;
    checks.push({
      id: 'page-count',
      label: `It has the expected ${pages.length} ${pages.length === 1 ? 'page' : 'pages'}`,
      passed: proxy.numPages === pages.length,
      detail: proxy.numPages === pages.length ? undefined : `Found ${proxy.numPages}`,
    });

    // Same size and orientation as each original page (as displayed).
    let sizesOk = proxy.numPages === pages.length;
    for (let i = 0; sizesOk && i < pages.length; i++) {
      const src = sourcePages[pages[i].index];
      const sideways = pages[i].rotation === 90 || pages[i].rotation === 270;
      const [ew, eh] = sideways ? [src.heightPt, src.widthPt] : [src.widthPt, src.heightPt];
      const out = opened.info.pages[i];
      sizesOk = Math.abs(out.widthPt - ew) < 0.5 && Math.abs(out.heightPt - eh) < 0.5 && out.rotation === 0;
    }
    checks.push({ id: 'page-sizes', label: 'Page sizes and orientation match the original', passed: sizesOk });

    let textChars = 0;
    let annotations = 0;
    for (let i = 1; i <= proxy.numPages; i++) {
      stopIfCancelled();
      const page = await proxy.getPage(i);
      const content = await page.getTextContent();
      for (const item of content.items) if ('str' in item) textChars += item.str.replace(/\s/g, '').length;
      annotations += (await page.getAnnotations()).length;
      page.cleanup();
    }
    stopIfCancelled();
    checks.push({
      id: 'no-text',
      label: 'No searchable or copyable text remains',
      passed: textChars === 0,
      detail: textChars ? `${textChars} characters of text found` : undefined,
    });

    const { info, metadata } = (await proxy.getMetadata()) as { info: Record<string, unknown>; metadata: unknown };
    const extraKeys = Object.keys(info).filter(
      (k) => !ALLOWED_INFO_KEYS.has(k) && !['PDFFormatVersion', 'Language', 'EncryptFilterName', 'IsLinearized', 'IsAcroFormPresent', 'IsXFAPresent', 'IsCollectionPresent', 'IsSignaturesPresent'].includes(k),
    );
    // PDF.js reports these flags on every file; they must all be off.
    const flagged = ['IsAcroFormPresent', 'IsXFAPresent', 'IsCollectionPresent', 'IsSignaturesPresent', ...(password === undefined ? ['EncryptFilterName'] : [])].filter((k) => !!info[k]);
    const metaOk = extraKeys.length === 0 && flagged.length === 0 && !metadata && info.Producer === (password === undefined ? 'Redacty' : undefined);
    checks.push({
      id: 'no-metadata',
      label: 'Original document details (title, author, dates, XMP) were not carried over',
      passed: metaOk,
      detail: metaOk ? undefined : `Unexpected: ${[...extraKeys, ...flagged].join(', ') || 'XMP metadata'}`,
    });

    // Look only at the PDF's structure, not inside image data: compressed
    // image bytes are random and can contain "/JS" by pure chance.
    // Two independent looks: a scan of the file's own bytes, and PDF.js's
    // parsed view (attachments, scripts, bookmarks, annotations, forms).
    const raw = decodeNames(withoutStreams(whole));
    const found = FORBIDDEN_STRUCTURES.filter(([key]) => new RegExp(`${key.replace('/', '\\/')}(?![A-Za-z])`).test(raw)).map(([, label]) => label);
    const attachments = await proxy.getAttachments();
    if (attachments && Object.keys(attachments).length) found.push('attachments');
    const scripts = await proxy.getJSActions();
    if (scripts && Object.keys(scripts).length) found.push('JavaScript');
    const outline = await proxy.getOutline();
    if (outline && outline.length) found.push('bookmarks');
    if (annotations) found.push('annotations');
    const fields = await proxy.getFieldObjects();
    if (fields && Object.keys(fields).length) found.push('form fields');
    stopIfCancelled();
    checks.push({
      id: 'no-active-content',
      label: 'No annotations, form fields, attachments, scripts, bookmarks or fonts',
      passed: found.length === 0,
      detail: found.length ? `Found: ${[...new Set(found)].join(', ')}` : undefined,
    });
  } finally {
    await opened.close();
  }
  return { passed: checks.every((c) => c.passed), checks };
}
