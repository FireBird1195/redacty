import { openPdf } from '../pdf/load';
import type { ExportPage, VerificationCheck, VerificationResult } from '../types/export';
import type { PageInfo } from '../types/pdf';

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
];

/** Removes the contents of every stream...endstream block (image data). */
export function withoutStreams(raw: string): string {
  return raw.replace(/stream\r?\n[\s\S]*?\r?\nendstream/g, 'stream endstream');
}

const ALLOWED_INFO_KEYS = new Set(['Producer']);

export async function verifyOutput(bytes: Uint8Array, pages: ExportPage[], sourcePages: PageInfo[]): Promise<VerificationResult> {
  const checks: VerificationCheck[] = [];
  let opened;
  try {
    opened = await openPdf(bytes, { fileName: 'output.pdf' });
    checks.push({ id: 'opens', label: 'The redacted PDF opens correctly', passed: true });
  } catch (err) {
    checks.push({ id: 'opens', label: 'The redacted PDF opens correctly', passed: false, detail: String(err) });
    return { passed: false, checks };
  }

  try {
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
    for (let i = 1; i <= proxy.numPages; i++) {
      const page = await proxy.getPage(i);
      const content = await page.getTextContent();
      for (const item of content.items) if ('str' in item) textChars += item.str.replace(/\s/g, '').length;
      page.cleanup();
    }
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
    const metaOk = extraKeys.length === 0 && !metadata && info.Producer === 'Redacty';
    checks.push({
      id: 'no-metadata',
      label: 'Original document details (title, author, dates, XMP) were not carried over',
      passed: metaOk,
      detail: metaOk ? undefined : `Unexpected: ${extraKeys.join(', ') || 'XMP metadata'}`,
    });

    // Look only at the PDF's structure, not inside image data: compressed
    // image bytes are random and can contain "/JS" by pure chance.
    const raw = withoutStreams(new TextDecoder('latin1').decode(bytes));
    const found = FORBIDDEN_STRUCTURES.filter(([key]) => new RegExp(`${key.replace('/', '\\/')}(?![A-Za-z])`).test(raw)).map(([, label]) => label);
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
