import { describe, expect, it } from 'vitest';
import { snapOutward } from '../../src/export/burn';
import { exportBudgetBytes, exportScale, MAX_EXPORT_PIXELS } from '../../src/export/exportPipeline';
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
