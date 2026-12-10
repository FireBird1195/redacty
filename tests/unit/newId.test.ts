import { afterEach, describe, expect, it, vi } from 'vitest';
import { newId } from '../../src/lib/newId';

describe('newId', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('makes a v4 UUID even where randomUUID is missing (http pages)', () => {
    const real = globalThis.crypto;
    vi.stubGlobal('crypto', { getRandomValues: <T extends ArrayBufferView>(a: T) => real.getRandomValues(a as never) as T });
    const id = newId();
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(newId()).not.toBe(id);
  });
});
