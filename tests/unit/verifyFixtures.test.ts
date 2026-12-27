/**
 * The in-browser verifier must reject files that still carry active content.
 * Here it is pointed at untouched fixtures that have annotations, scripts,
 * form fields, metadata and attachments: every one must fail.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { openPdf } from '../../src/pdf/load';
import { verifyOutput } from '../../src/export/verify';
import { addSheet, createOutputDocument, plainPassword, saveLocked, saveOutput } from '../../src/export/build';
import { MAX_FILE_BYTES } from '../../src/lib/limits';

const fixture = (name: string) => new Uint8Array(readFileSync(new URL(`../fixtures/${name}`, import.meta.url)));

async function verify(name: string) {
  const bytes = fixture(name);
  const doc = await openPdf(bytes.slice(), { fileName: name });
  const pages = doc.info.pages.map((p) => ({ index: p.index, rotation: p.rotation }));
  const sourcePages = doc.info.pages;
  await doc.close();
  return verifyOutput(bytes, pages, sourcePages);
}

describe('the verifier rejects files that were never redacted', () => {
  it.each([
    ['08-annotations-and-javascript.pdf', ['no-active-content']],
    ['09-form-fields.pdf', ['no-active-content']],
    ['10-metadata-and-attachment.pdf', ['no-metadata', 'no-active-content']],
    ['05-fake-pii.pdf', ['no-text']],
  ])('%s', async (name, mustFail) => {
    const result = await verify(name);
    expect(result.passed).toBe(false);
    const failed = result.checks.filter((c) => !c.passed).map((c) => c.id);
    for (const id of mustFail) expect(failed).toContain(id);
  });
});

describe('cancelling during the final check', () => {
  // GPT round 2, H1: Cancel pressed while the new file is being checked must
  // stop the export, never let it finish and offer a download. The signal
  // below "presses Cancel" the Nth time the checker looks at it, so every
  // point where it looks is covered, from opening the file to the last page.
  function cancelAfter(looks: number) {
    const real = new AbortController();
    let seen = 0;
    const signal = {
      get aborted() {
        if (++seen >= looks) real.abort();
        return real.signal.aborted;
      },
      addEventListener: (...a: Parameters<AbortSignal['addEventListener']>) => real.signal.addEventListener(...a),
      removeEventListener: (...a: Parameters<AbortSignal['removeEventListener']>) => real.signal.removeEventListener(...a),
    } as unknown as AbortSignal;
    return { signal, looks: () => seen };
  }

  it('stops with a cancel wherever Cancel lands', async () => {
    const bytes = fixture('12-large-100-pages.pdf');
    const doc = await openPdf(bytes.slice(), { fileName: 'large.pdf' });
    const pages = doc.info.pages.map((p) => ({ index: p.index, rotation: p.rotation }));
    const sourcePages = doc.info.pages;
    await doc.close();
    // How many times a full, uncancelled check looks at the signal.
    const counter = cancelAfter(Infinity);
    await verifyOutput(bytes, pages, sourcePages, counter.signal);
    const total = counter.looks();
    expect(total).toBeGreaterThan(100); // at least once per page
    for (const n of [1, 2, 3, 4, 5, 50, total - 1, total]) {
      await expect(verifyOutput(bytes, pages, sourcePages, cancelAfter(n).signal), `Cancel at look ${n}`).rejects.toMatchObject({ name: 'AbortError' });
    }
  });
});

describe('a file locked with a password', () => {
  const jpeg = fixture('25-card-photo-sideways.jpg');
  const page = { index: 0, rotation: 0 as const };
  const size = { index: 0, widthPt: 595, heightPt: 842, rotation: 0 as const };
  const build = async () => {
    const doc = await createOutputDocument();
    await addSheet(doc, { width: 595, height: 842 }, [{ jpeg, at: { x: 0, y: 0, width: 595, height: 842 } }]);
    return doc;
  };
  const failed = async (bytes: Uint8Array, password?: string) => (await verifyOutput(bytes, [page], [size], undefined, password)).checks.filter((c) => !c.passed).map((c) => c.id);

  it.each(['short', 'with spaces and #/<>()', 'पासवर्ड', 'x'.repeat(200)])('opens with %s and with nothing else, and passes every check', async (password) => {
    const doc = await build();
    await saveOutput(doc); // as the export does: checked open first
    const bytes = await saveLocked(doc, password);
    expect(await failed(bytes, password)).toEqual([]);
    await expect(openPdf(bytes, { fileName: 'x.pdf' })).rejects.toMatchObject({ kind: 'password-required' });
    await expect(openPdf(bytes, { fileName: 'x.pdf', password: 'wrong' })).rejects.toMatchObject({ kind: 'password-incorrect' });
    const raw = new TextDecoder('latin1').decode(bytes);
    expect(raw).not.toContain('/Info');
    expect(raw).not.toContain('\xff\xd8\xff');
  });

  it('takes the same letters typed another way', async () => {
    const bytes = await saveLocked(await build(), 'cafe\u0301');
    expect(plainPassword('cafe\u0301')).toBe('café');
    expect(await failed(bytes, 'café')).toEqual([]);
  });

  it('is never passed off as locked when it is not, or as open when it is locked', async () => {
    expect(await failed(await saveOutput(await build()), 'secret')).toContain('password');
    const locked = await saveLocked(await build(), 'secret');
    expect(await failed(locked)).toEqual(['opens']);
    expect(await failed(locked, 'other')).toEqual(['opens']);
  });
});

describe('a finished file bigger than the 50 MB limit for opened files', () => {
  it('is still checked and passes', async () => {
    // One page whose image is padded past the limit.
    const jpeg = fixture('25-card-photo-sideways.jpg');
    const big = new Uint8Array(MAX_FILE_BYTES + 1024 * 1024);
    big.set(jpeg);
    const out = await createOutputDocument();
    await addSheet(out, { width: 595, height: 842 }, [{ jpeg: big, at: { x: 0, y: 0, width: 595, height: 842 } }]);
    const bytes = await saveOutput(out);
    expect(bytes.length).toBeGreaterThan(MAX_FILE_BYTES);

    const result = await verifyOutput(bytes, [{ index: 0, rotation: 0 }], [{ index: 0, widthPt: 595, heightPt: 842, rotation: 0 }]);
    expect(result.checks.filter((c) => !c.passed)).toEqual([]);
    expect(result.passed).toBe(true);

    // The limit still holds for files people open.
    await expect(openPdf(bytes, { fileName: 'big.pdf' })).rejects.toMatchObject({ kind: 'too-large' });
  });
});
