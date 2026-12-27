/// <reference lib="webworker" />
/**
 * The image reader's own thread, so reading never freezes the page.
 *
 * It runs two small neural networks (and a third for Hindi words) with ONNX Runtime's WebAssembly build.
 * The runtime and both networks come from Redacty's own site (about 27 MB the
 * first time, then the browser's normal cache), are kept in this thread's
 * memory only, and see nothing but the pixels the page sends here. Nothing is
 * sent anywhere.
 */
import * as ort from 'onnxruntime-web/wasm';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import findUrl from './models/find-words.onnx?url';
import readUrl from './models/read-words.onnx?url';
import hindiUrl from './models/read-hindi.onnx?url';
import { readImage, type Runner } from './read';

export type ToWorker = { type: 'load' } | { type: 'load-hindi' } | { type: 'read'; id: number; image: ImageData; thorough: boolean };

export type FromWorker =
  | { type: 'download'; loaded: number; total: number }
  | { type: 'ready' }
  | { type: 'load-failed'; message: string; network: boolean }
  | { type: 'progress'; id: number; fraction: number }
  | { type: 'words'; id: number; words: { text: string; x0: number; y0: number; x1: number; y1: number; endOfLine: boolean; confidence: number }[]; hindiMissing: boolean }
  | { type: 'read-failed'; id: number; message: string };

const post = (m: FromWorker) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m);

ort.env.wasm.wasmPaths = { wasm: new URL(wasmUrl, self.location.href).href };
// Several processor cores when the page is "cross-origin isolated" (the site
// sends the headers for it), which makes reading two to three times faster.
// Otherwise (an older browser, a host without the headers) one core.
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(4, navigator.hardwareConcurrency || 1)) : 1;
ort.env.wasm.proxy = false;
ort.env.logLevel = 'error';

/** Bytes fetched so far for each file, for one honest download bar. */
const progress = new Map<string, { loaded: number; total: number }>();

function report() {
  let loaded = 0;
  let total = 0;
  for (const p of progress.values()) {
    loaded += p.loaded;
    total += p.total;
  }
  post({ type: 'download', loaded, total });
}

async function fetchBytes(url: string, expected: number, quiet = false): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download failed (${res.status})`);
  if (quiet) return new Uint8Array(await res.arrayBuffer());
  const total = Number(res.headers.get('content-length')) || expected;
  progress.set(url, { loaded: 0, total });
  if (!res.body) {
    const buf = new Uint8Array(await res.arrayBuffer());
    progress.set(url, { loaded: total, total });
    report();
    return buf;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    progress.set(url, { loaded, total: Math.max(total, loaded) });
    report();
  }
  const out = new Uint8Array(loaded);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  progress.set(url, { loaded, total: loaded });
  report();
  return out;
}

let hindi: Promise<ort.InferenceSession> | null = null;

/**
 * The Hindi word reader (4 MB) is only fetched when a page has words the main
 * reader can't make out, or early on a computer (see main.tsx).
 */
function loadHindi(): Promise<ort.InferenceSession> {
  hindi ??= fetchBytes(new URL(hindiUrl, self.location.href).href, 3_989_000, true).then((bytes) =>
    ort.InferenceSession.create(bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }),
  );
  hindi.catch(() => {
    hindi = null;
  });
  return hindi;
}

let runner: Promise<Runner> | null = null;

function load(): Promise<Runner> {
  runner ??= (async () => {
    // Fetched here (rather than by the runtime) so the download can show progress.
    const [wasm, find, read] = await Promise.all([
      fetchBytes(new URL(wasmUrl, self.location.href).href, 14_848_852),
      fetchBytes(new URL(findUrl, self.location.href).href, 8_078_000),
      fetchBytes(new URL(readUrl, self.location.href).href, 4_198_000),
    ]);
    ort.env.wasm.wasmBinary = wasm;
    const options: ort.InferenceSession.SessionOptions = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
    const det = await ort.InferenceSession.create(find, options);
    const rec = await ort.InferenceSession.create(read, options);
    return {
      async det(input) {
        const out = await det.run({ input: new ort.Tensor('float32', input, [1, 3, 1024, 1024]) });
        const logits = out.logits;
        const data = logits.data as Float32Array;
        logits.dispose();
        return data;
      },
      async rec(input, n) {
        const out = await rec.run({ input: new ort.Tensor('float32', input, [n, 3, 32, 128]) });
        const logits = out.logits;
        const res = { data: logits.data as Float32Array, steps: logits.dims[1], classes: logits.dims[2] };
        logits.dispose();
        return res;
      },
      async hindi(input, n, width) {
        const session = await loadHindi();
        const out = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', input, [n, 3, 48, width]) });
        const probs = out[session.outputNames[0]];
        const res = { data: probs.data as Float32Array, steps: probs.dims[1], classes: probs.dims[2] };
        probs.dispose();
        return res;
      },
    };
  })();
  runner.catch(() => {
    runner = null;
  });
  return runner;
}

// The runtime starts its helper threads from this same file; those run the
// runtime's own message handling, not the reader's.
const isHelperThread = self.name.startsWith('em-pthread');
if (!isHelperThread) self.onmessage = async (e: MessageEvent<ToWorker>) => {
  const msg = e.data;
  if (msg.type === 'load') {
    try {
      await load();
      post({ type: 'ready' });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      post({ type: 'load-failed', message, network: err instanceof TypeError || /fetch|network|download/i.test(message) });
    }
    return;
  }
  if (msg.type === 'load-hindi') {
    // Only a head start: if it fails, the first page that needs it asks again.
    await load().then(loadHindi).catch(() => {});
    return;
  }
  if (msg.type === 'read') {
    try {
      const run = await load();
      const { data, width, height } = msg.image;
      let hindiMissing = false;
      const words = await readImage({ data, width, height }, run, {
        thorough: msg.thorough,
        onProgress: (fraction) => post({ type: 'progress', id: msg.id, fraction }),
        onHindiMissing: () => (hindiMissing = true),
      });
      post({ type: 'words', id: msg.id, words, hindiMissing });
    } catch (err) {
      post({ type: 'read-failed', id: msg.id, message: err instanceof Error ? err.message : String(err) });
    }
  }
};
