/** The image reader's own thread: what happens when it dies, and that each picture gets its own answer. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FromWorker, ToWorker } from '../../src/ocr/doctr/worker';

class FakeWorker {
  static all: FakeWorker[] = [];
  onmessage: ((e: { data: FromWorker }) => void) | null = null;
  onerror: ((e: { message: string; preventDefault: () => void }) => void) | null = null;
  ended = false;
  reads: number[] = [];
  constructor() {
    FakeWorker.all.push(this);
  }
  postMessage(m: ToWorker) {
    if (this.ended) return;
    if (m.type === 'load') queueMicrotask(() => this.say({ type: 'ready' }));
    if (m.type === 'read') this.reads.push(m.id);
  }
  say(data: FromWorker) {
    this.onmessage?.({ data });
  }
  answer(id: number, text: string, hindiMissing = false) {
    this.say({ type: 'words', id, words: [{ text, x0: 0, y0: 0, x1: 1, y1: 1, endOfLine: true, confidence: 1 }], hindiMissing });
  }
  die() {
    this.onerror?.({ message: 'out of memory', preventDefault: () => {} });
  }
  terminate() {
    this.ended = true;
  }
}

const picture = () => ({ width: 1, height: 1, getContext: () => ({ getImageData: () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }) }) }) as unknown as HTMLCanvasElement;

let ocr: typeof import('../../src/ocr/ocr');
beforeEach(async () => {
  FakeWorker.all = [];
  vi.stubGlobal('Worker', FakeWorker);
  vi.resetModules();
  ocr = await import('../../src/ocr/ocr');
  return () => vi.unstubAllGlobals();
});
const asked = (worker: number, reads: number) => vi.waitFor(() => expect(FakeWorker.all[worker]?.reads).toHaveLength(reads));

describe('the image reader', () => {
  it('starts again after its thread died, instead of waiting for it forever', async () => {
    const first = ocr.recognizeWords(picture());
    const failed = expect(first).rejects.toThrow('out of memory');
    await asked(0, 1);
    FakeWorker.all[0].die();
    await failed;
    expect(FakeWorker.all[0].ended).toBe(true);

    const second = ocr.recognizeWords(picture());
    await asked(1, 1);
    FakeWorker.all[1].answer(FakeWorker.all[1].reads[0], 'hello');
    expect((await second).words.map((w) => w.text)).toEqual(['hello']);
  });

  it('says Hindi is missing only for the picture it is missing from', async () => {
    const one = ocr.recognizeWords(picture());
    const two = ocr.recognizeWords(picture());
    await asked(0, 2);
    const [w] = FakeWorker.all;
    w.answer(w.reads[0], 'one', true);
    w.answer(w.reads[1], 'two');
    expect((await one).hindiMissing).toBe(true);
    expect((await two).hindiMissing).toBe(false);
  });
});
