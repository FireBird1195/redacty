import { describe, expect, it } from 'vitest';
import { backgroundTurn, holdBackground } from '../../src/state/backgroundGate';
import { scanEveryPage } from '../../src/state/useBarcodeScan';

describe('background checks step aside while the person waits on an export', () => {
  it('a page scan waits while held, and goes on once released', async () => {
    const scanned: number[] = [];
    const release = holdBackground();
    const run = scanEveryPage(3, async (i) => (scanned.push(i), []), { waitTurn: backgroundTurn });
    await new Promise((r) => setTimeout(r, 20));
    expect(scanned).toEqual([]);
    release();
    const result = await run;
    expect(scanned).toEqual([0, 1, 2]);
    expect(result?.status).toBe('done');
  });

  it('two holds: work goes on only after both are released; releasing twice is harmless', async () => {
    const a = holdBackground();
    const b = holdBackground();
    let through = false;
    const turn = backgroundTurn().then(() => (through = true));
    a();
    a();
    await new Promise((r) => setTimeout(r, 10));
    expect(through).toBe(false);
    b();
    await turn;
    expect(through).toBe(true);
    await expect(backgroundTurn()).resolves.toBeUndefined();
  });
});
