import { describe, expect, it } from 'vitest';
import { scanEveryPage } from '../../src/state/useBarcodeScan';
import type { DetectionCandidate } from '../../src/types/detection';

const code = (page: number) => ({ id: `qr-${page}`, page }) as unknown as DetectionCandidate;

describe('QR and barcode scan over all pages', () => {
  it('is done only when every page was checked', async () => {
    const r = await scanEveryPage(3, async (i) => (i === 1 ? [code(1)] : []));
    expect(r).toEqual({ status: 'done', found: [code(1)] });
  });
  it('is partial, naming the pages, when some pages fail', async () => {
    const r = await scanEveryPage(3, async (i) => {
      if (i === 2) throw new Error('reader failed');
      return i === 0 ? [code(0)] : [];
    });
    expect(r).toEqual({ status: 'partial', found: [code(0)], failedPages: [2] });
  });
  it('is an error when no page could be checked, even if nothing was found', async () => {
    const r = await scanEveryPage(2, async () => {
      throw new Error('offline');
    });
    expect(r).toEqual({ status: 'error', found: [], failedPages: [0, 1] });
  });
  it('returns nothing once cancelled', async () => {
    let stop = false;
    const r = await scanEveryPage(3, async () => ((stop = true), []), { cancelled: () => stop });
    expect(r).toBeNull();
  });
});
