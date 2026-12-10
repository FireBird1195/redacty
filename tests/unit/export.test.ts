import { describe, expect, it } from 'vitest';
import { snapOutward } from '../../src/export/burn';
import { exportScale, MAX_EXPORT_PIXELS } from '../../src/export/exportPipeline';
import { withoutStreams } from '../../src/export/verify';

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

describe('safeOutputName', () => {
  it('keeps ordinary names', () => {
    expect(safeOutputName('Payslip March.pdf')).toBe('Payslip March-redacted.pdf');
  });
  it('drops names that carry an identifier', () => {
    expect(safeOutputName('Asha_PAN_ABCPT1234Q.pdf')).toBe('redacted-document.pdf');
    expect(safeOutputName('statement_9876543210.PDF')).toBe('redacted-document.pdf');
  });
  it('removes characters that are not allowed in file names', () => {
    expect(safeOutputName('a/b:c*?.pdf')).toBe('a-b-c-redacted.pdf');
  });
});
