import { describe, expect, it } from 'vitest';
import { snapOutward } from '../../src/export/burn';
import { exportBudgetBytes, exportScale, MAX_EXPORT_PIXELS, memoryBudget } from '../../src/export/exportPipeline';
import { decodeNames, withoutStreams } from '../../src/export/verify';

describe('snapping boxes to whole pixels', () => {
  it('rounds outward and adds a 1px margin, so partly covered pixels become black', () => {
    expect(snapOutward({ x: 10.4, y: 20.6, width: 5.2, height: 3.1 }, 100, 100)).toEqual({ x: 9, y: 19, width: 8, height: 6 });
  });
  it('never goes outside the canvas', () => {
    expect(snapOutward({ x: -5, y: 95, width: 20, height: 20 }, 100, 100)).toEqual({ x: 0, y: 94, width: 16, height: 6 });
  });
});

describe('export resolution', () => {
  it('uses the requested DPI for normal pages', () => {
    expect(exportScale(595, 842, 150)).toBeCloseTo(150 / 72);
    expect(exportScale(595, 842, 300)).toBeCloseTo(300 / 72);
  });
  it('reduces resolution for huge pages to stay under the device canvas limit', () => {
    const s = exportScale(2384, 3370, 300); // A0 at 300 DPI would be ~139 megapixels
    expect(2384 * s * 3370 * s).toBeLessThanOrEqual(MAX_EXPORT_PIXELS + 1);
  });
});

describe('structure scan ignores binary image data', () => {
  it('removes stream contents', () => {
    expect(withoutStreams('<< /Length 3 >>\nstream\n/JS\nendstream')).toBe('<< /Length 3 >>\nstream endstream');
  });
});

import { safeOutputName } from '../../src/export/exportPipeline';
import { nameLooksPrivate, tidyFileName } from '../../src/export/outputName';

describe('output file name', () => {
  it('never reuses the original name, which may hold a person\'s name or an ID', () => {
    expect(safeOutputName('Asha_bank_statement_December.pdf')).toBe('redacted-document.pdf');
    expect(safeOutputName('Payslip March.pdf')).toBe('redacted-document.pdf');
  });
  it('flags typed names that carry an identifier, with _ or - between words', () => {
    for (const n of ['Asha_PAN_ABCPT1234Q.pdf', 'statement_9876543210.PDF', 'bank-123456789012.pdf', 'payslip-9876543210-nov.pdf', '9876543210-redacted.pdf']) {
      expect(nameLooksPrivate(n), n).toBe(true);
    }
    expect(nameLooksPrivate('march-payslip.pdf')).toBe(false);
  });
  it('makes typed names safe for any system', () => {
    expect(tidyFileName('a/b:c*?')).toBe('a-b-c.pdf');
    expect(tidyFileName('  march statement.PDF ')).toBe('march statement.pdf');
    expect(tidyFileName('...')).toBe('redacted-document.pdf');
  });
});

describe('whole-document memory ceiling', () => {
  const MB = 1024 * 1024;
  it('scales with the memory the browser reports, within limits', () => {
    expect(exportBudgetBytes({ deviceMemoryGb: 4 })).toBe(256 * MB);
    expect(exportBudgetBytes({ deviceMemoryGb: 1 })).toBe(96 * MB);
    expect(exportBudgetBytes({ deviceMemoryGb: 32 })).toBe(512 * MB);
  });
  it('is cautious when the browser does not say, more so on phones', () => {
    expect(exportBudgetBytes({ phone: true })).toBe(150 * MB);
    expect(exportBudgetBytes({ phone: false })).toBe(400 * MB);
  });
  it('stops the export on the page that passes the budget, with advice', () => {
    const spend = memoryBudget(100 * MB, 10, 'print');
    spend(40 * MB, 0);
    spend(40 * MB, 1);
    expect(() => spend(40 * MB, 2)).toThrow(/too big to export on this device.*100 MB by page 3 of 10.*Try a lower quality/);
    try {
      memoryBudget(1, 1, 'standard')(2, 0);
    } catch (err) {
      expect((err as { kind: string }).kind).toBe('too-large');
    }
  });
  it('lets an export that fits run to the end', () => {
    const spend = memoryBudget(100 * MB, 3, 'standard');
    expect(() => [0, 1, 2].forEach((i) => spend(33 * MB, i))).not.toThrow();
  });
});

describe('structure scan edge cases', () => {
  it('finds structure after a stream whose end marker has no line break before it', () => {
    const raw = '1 0 obj << /Length 5 >>\nstream\nhelloendstream\nendobj\n2 0 obj << /OpenAction << /S /JavaScript /JS (1) >> >>\nendobj\n3 0 obj << >>\nstream\nworld\nendstream';
    expect(withoutStreams(raw)).toContain('/JavaScript');
  });
  it('decodes escaped names, so /J#53 is seen as /JS', () => {
    expect(decodeNames('<< /J#53 (x) >>')).toContain('/JS');
  });
});

import { mostlyBlack, verifyBurned } from '../../src/export/burn';

describe('checking a burned box tolerates anti-fingerprinting noise', () => {
  // Safari 26, Brave and others add faint random noise to pixels read back by
  // a page. A box filled with black must still pass; an unfilled one must not.
  function fakeCtx(fill: (i: number) => [number, number, number, number]) {
    return {
      canvas: { width: 40, height: 40 },
      getImageData: (_x: number, _y: number, w: number, h: number) => {
        const data = new Uint8ClampedArray(w * h * 4);
        for (let p = 0; p < w * h; p++) data.set(fill(p), p * 4);
        return { data };
      },
    } as unknown as CanvasRenderingContext2D;
  }
  const box = [{ x: 5, y: 5, width: 10, height: 10 }];

  it('passes pure black', () => expect(verifyBurned(fakeCtx(() => [0, 0, 0, 255]), box)).toBe(true));
  it('passes black with small noise', () => expect(verifyBurned(fakeCtx((p) => [p % 21, (p * 7) % 19, (p * 3) % 17, 255 - (p % 3)]), box)).toBe(true));
  it('fails if any pixel is paper-white', () => expect(verifyBurned(fakeCtx((p) => (p === 37 ? [250, 250, 250, 255] : [0, 0, 0, 255])), box)).toBe(false));
  it('fails grey text left visible', () => expect(verifyBurned(fakeCtx(() => [120, 120, 120, 255]), box)).toBe(false));
  it('fails a see-through fill', () => expect(verifyBurned(fakeCtx(() => [0, 0, 0, 120]), box)).toBe(false));
});

describe('checking the boxes in a saved JPG', () => {
  const W = 200;
  const box = [{ x: 21, y: 21, width: 98, height: 58 }]; // 100 x 60 with its margin
  const saved = (value: (x: number, y: number) => number) =>
    ({
      canvas: { width: W, height: W },
      getImageData: (_x: number, _y: number, w: number, h: number) => {
        const data = new Uint8ClampedArray(w * h * 4);
        for (let p = 0; p < w * h; p++) data.set([...Array(3).fill(value(p % w, Math.floor(p / w))), 255], p * 4);
        return { data };
      },
    }) as unknown as CanvasRenderingContext2D;

  it('allows the shadow compression leaves near the edge', () => expect(mostlyBlack(saved((x) => (x < 4 ? 150 : 0)), box)).toBe(true));
  it('fails a small bright patch inside a box, however black the rest is', () => {
    expect(mostlyBlack(saved((x, y) => (x >= 45 && x < 53 && y >= 26 && y < 34 ? 255 : 0)), box)).toBe(false);
  });
  it('fails a box that was never painted', () => expect(mostlyBlack(saved(() => 255), box)).toBe(false));
});
