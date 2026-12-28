/**
 * The set of files being worked on. Holds every file's boxes, suggestions and
 * progress, keeps only the file on screen open, and reads the others one at a
 * time in the background.
 *
 * Files on screen and off are read again more deeply once everything has been
 * read normally. Nothing waits for that, least of all an export.
 *
 * A plain class rather than React state, because its work (reading, learning,
 * redacting files that aren't on screen) goes on whatever is being shown.
 *
 * Privacy: everything here lives in this tab's memory. The files are read
 * from the person's own disk when needed and never leave it. The only thing
 * ever stored is a layout they chose to save (src/layouts/store.ts).
 */
import { learnFrom } from '../layouts/learn';
import { bestMatch, FEWEST_MARKS } from '../layouts/match';
import { deleteLayout, loadLayouts, renameLayout, saveLayout, withoutDetails } from '../layouts/store';
import type { Layout } from '../layouts/types';
import { MAX_FILES } from '../lib/limits';
import { newId } from '../lib/newId';
import { readerComesEarly } from '../ocr/ocr';
import { openPdf, type OpenedPdf } from '../pdf/load';
import { pdfNameFor } from '../pdf/sniff';
import { backgroundTurn } from '../state/backgroundGate';
import { rememberEnabled } from '../state/rememberBoxes';
import { initialRedactionState, redactionReducer, type RedactionAction } from '../state/redactionReducer';
import type { DetectionCandidate } from '../types/detection';
import { LoadError } from '../types/pdf';
import type { RedactionRect } from '../types/redaction';
import { acceptedIds, combine, coveredShare, detected, readableImages, type Suggestions } from './combine';
import { readSource } from './openSource';
import { drawPreview } from './preview';
import { lookDeeper, NOT_READ, readAll, readImages, readText, type ReadContext } from './read';
import { exampleOf, findSameSpots, pageWordsOf, shownPages } from './same';
import type { BatchFile, BatchState, Reading } from './types';

/** Wait for a pause in the work before learning from it. */
const LEARN_AFTER_MS = 500;

export const isLocked = (f: BatchFile) => f.problem === 'password-required' || f.problem === 'password-incorrect';

export class Batch {
  private state: BatchState;
  private listeners = new Set<() => void>();
  private stopped = true;
  /** The file on screen: cancelled when another takes its place. */
  private front: AbortController | null = null;
  /** The file being read in the background. */
  private back: { id: string; controller: AbortController } | null = null;
  private pumping = false;
  /** Word files and photos, already made into PDFs. */
  private converted = new Map<string, Blob>();
  /** Passwords that worked, tried on the other locked files. Memory only. */
  private passwords: string[] = [];
  private passwordOf = new Map<string, string>();
  private triedPasswords = new Map<string, number>();
  private views = new Map<string, { page: number; zoom: number }>();
  /** The person has finished redacting a file. */
  private finished = false;
  private learnTimer: ReturnType<typeof setTimeout> | undefined;
  /** The deeper scan going on now, of one file at a time. */
  private deeper: { id: string; controller: AbortController } | null = null;
  /** Files the person asked to have scanned deeper, on a device that doesn't do it by itself. */
  private askedDeeper = new Set<string>();
  private found = new WeakMap<Reading, DetectionCandidate[]>();
  private listed = new WeakMap<BatchFile, Suggestions>();
  /** What "Redact all files" covered in the file it was pressed in, so a box taken off since isn't put back. Ids are only unique within a file. */
  private swept: { id: string; ids: Set<string> } | null = null;

  constructor(sources: File[]) {
    const files = sources.slice(0, MAX_FILES).map((s, i) => newFile(s, i + 1));
    this.state = {
      files,
      currentId: files[0].id,
      doc: null,
      unlocked: false,
      learned: [],
      picked: null,
      savedLayouts: loadLayouts(),
      fits: null,
      layoutReady: false,
      sweep: null,
    };
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  get = (): BatchState => this.state;

  get current(): BatchFile {
    return this.state.files.find((f) => f.id === this.state.currentId)!;
  }

  file(id: string): BatchFile | undefined {
    return this.state.files.find((f) => f.id === id);
  }

  private set(change: Partial<BatchState>) {
    this.state = { ...this.state, ...change };
    for (const l of this.listeners) l();
  }

  private patch(id: string, change: Partial<BatchFile>) {
    this.set({ files: this.state.files.map((f) => (f.id === id ? { ...f, ...change } : f)) });
  }

  // ── Opening and moving between files ──────────────────────────────────

  start() {
    if (!this.stopped) return;
    this.stopped = false;
    void this.show(this.state.currentId);
  }

  /** Closes everything and frees its memory. */
  stop() {
    this.stopped = true;
    clearTimeout(this.learnTimer);
    this.back?.controller.abort();
    this.deeper?.controller.abort();
    this.closeFront();
    for (const f of this.state.files) if (f.preview) URL.revokeObjectURL(f.preview.url);
    this.state = { ...this.state, files: this.state.files.map((f) => ({ ...f, preview: undefined })) };
  }

  private closeFront() {
    this.front?.abort();
    this.front = null;
    const { doc } = this.state;
    if (doc) {
      this.state = { ...this.state, doc: null };
      void doc.close();
    }
  }

  /** Go to another file. The one being left teaches the rest. */
  go(id: string) {
    if (id === this.state.currentId || !this.file(id)) return;
    this.finishCurrent();
    void this.show(id);
  }

  /** The next file (or the one before), if there is one. */
  neighbour(step: 1 | -1): BatchFile | undefined {
    const { files, currentId } = this.state;
    return files[files.findIndex((f) => f.id === currentId) + step];
  }

  private async show(id: string, password?: string) {
    this.closeFront();
    const file = this.file(id)!;
    // The file on screen comes first: a background job on the same file, or
    // one that would compete with reading this one, steps aside.
    if (this.back && (this.back.id === id || !file.reading.finished)) this.back.controller.abort();
    this.deeper?.controller.abort();
    const controller = new AbortController();
    this.front = controller;
    const wasLocked = isLocked(file);
    this.set({ currentId: id, unlocked: false, fits: null });
    // Known not to open: say so again, without another try.
    if (file.problem && !wasLocked) return this.pump();
    if (wasLocked && password === undefined && !this.hasNewPasswords(id)) return this.pump();
    try {
      const doc = await this.open(file, controller.signal, password);
      if (controller.signal.aborted) return void doc.close();
      this.patch(id, { info: doc.info, problem: undefined, looked: true });
      this.set({ doc, unlocked: wasLocked });
      void this.readFront(id, doc, controller.signal);
    } catch (err) {
      if (controller.signal.aborted) return;
      const problem = err instanceof LoadError ? err.kind : 'unknown';
      this.patch(id, { problem, wrongTries: file.wrongTries + (problem === 'password-incorrect' ? 1 : 0) });
      this.pump();
    }
  }

  private async open(file: BatchFile, signal: AbortSignal, password?: string): Promise<OpenedPdf> {
    const ready = this.converted.get(file.id);
    let bytes: Uint8Array;
    let { convertedFrom, photo } = file;
    if (ready) bytes = new Uint8Array(await ready.arrayBuffer());
    else {
      const source = await readSource(file.source, signal);
      bytes = source.bytes;
      if (source.convertedFrom) {
        ({ convertedFrom, photo } = source);
        this.converted.set(file.id, new Blob([bytes as BlobPart]));
        this.patch(file.id, { convertedFrom, photo, pixels: source.pixels });
      }
    }
    const options = { fileName: convertedFrom && !photo ? pdfNameFor(file.name) : file.name, signal, fingerprint: rememberEnabled() };
    if (password !== undefined) {
      const doc = await openPdf(bytes, { ...options, password });
      this.passwordOf.set(file.id, password);
      if (!this.passwords.includes(password)) this.passwords.push(password);
      return doc;
    }
    const known = this.passwordOf.get(file.id);
    let last: unknown;
    for (const p of known === undefined ? [undefined, ...this.passwords] : [known]) {
      try {
        const doc = await openPdf(bytes, { ...options, password: p });
        if (p !== undefined) this.passwordOf.set(file.id, p);
        return doc;
      } catch (err) {
        const kind = (err as Partial<LoadError>).kind;
        if (kind !== 'password-required' && kind !== 'password-incorrect') throw err;
        last = err;
      }
    }
    this.triedPasswords.set(file.id, this.passwords.length);
    void last;
    throw new LoadError('password-required');
  }

  /** A file to export. The one on screen is already open; the others open just for this. */
  async openForExport(id: string, signal: AbortSignal): Promise<{ doc: OpenedPdf; done: () => Promise<void> }> {
    const { doc, currentId } = this.state;
    if (doc && id === currentId) return { doc, done: async () => {} };
    const opened = await this.open(this.file(id)!, signal);
    return { doc: opened, done: () => opened.close() };
  }

  private hasNewPasswords = (id: string) => this.passwords.length > (this.triedPasswords.get(id) ?? 0);

  unlock(password: string) {
    void this.show(this.state.currentId, password);
  }

  /** Takes a file out of the set. Returns false if it was the only one. */
  remove(id: string): boolean {
    const { files, currentId } = this.state;
    if (files.length === 1) return false;
    const next = id === currentId ? (this.neighbour(1) ?? this.neighbour(-1)) : undefined;
    const gone = this.file(id);
    if (this.back?.id === id) this.back.controller.abort();
    if (this.deeper?.id === id) this.deeper.controller.abort();
    if (next) this.closeFront();
    this.set({ files: files.filter((f) => f.id !== id), ...(next ? { currentId: next.id } : {}) });
    if (gone?.preview) URL.revokeObjectURL(gone.preview.url);
    this.converted.delete(id);
    if (next) void this.show(next.id);
    return true;
  }

  /** Adds files to the end of the set. Returns how many didn't fit. */
  add(sources: File[]): number {
    const { files } = this.state;
    const from = Math.max(...files.map((f) => f.number)) + 1;
    const room = sources.slice(0, Math.max(0, MAX_FILES - files.length));
    this.set({ files: [...files, ...room.map((s, i) => newFile(s, from + i))] });
    this.pump();
    return sources.length - room.length;
  }

  viewOf = (id: string) => this.views.get(id) ?? { page: 0, zoom: 1 };
  keepView(id: string, view: { page: number; zoom: number }) {
    this.views.set(id, view);
  }

  // ── Reading ───────────────────────────────────────────────────────────

  private read(id: string, change: Partial<Reading>) {
    const f = this.file(id);
    if (f) this.patch(id, { reading: { ...f.reading, ...change } });
  }

  private context(id: string, doc: OpenedPdf, signal: AbortSignal): ReadContext {
    return {
      proxy: doc.proxy,
      signal,
      pages: () => shownPages(this.file(id)!),
      get: () => this.file(id)?.reading ?? NOT_READ,
      set: (change) => !signal.aborted && this.read(id, change),
    };
  }

  private async readFront(id: string, doc: OpenedPdf, signal: AbortSignal) {
    const ctx = this.context(id, doc, signal);
    const fresh = !this.file(id)!.reading.finished;
    await readText(ctx);
    this.pump();
    await this.refreshPreview(id, doc);
    await readAll(ctx);
    if (signal.aborted) return;
    if (fresh) this.afterReading(id);
    this.checkFit();
    this.pump();
  }

  private async refreshPreview(id: string, doc: OpenedPdf) {
    const f = this.file(id);
    if (!f) return;
    const page = shownPages(f)[0];
    if (f.preview?.rotation === page.rotation) return;
    const preview = await drawPreview(doc.proxy, page);
    if (!preview) return;
    if (this.stopped || !this.file(id)) return URL.revokeObjectURL(preview.url);
    const old = this.file(id)?.preview;
    this.patch(id, { preview });
    if (old) URL.revokeObjectURL(old.url);
  }

  /** The person asked for the images to be read again. */
  readImagesNow() {
    const { doc, currentId } = this.state;
    if (!doc || !this.front) return;
    this.deeper?.controller.abort();
    // The reader may be there now, so scans that couldn't run get another chance.
    this.set({ files: this.state.files.map((f) => (f.reading.deep.status === 'failed' ? { ...f, reading: { ...f.reading, deep: { ...f.reading.deep, status: 'waiting' } } } : f)) });
    void readImages(this.context(currentId, doc, this.front.signal)).then(() => this.pump());
  }

  /**
   * Does the deeper scan of this file start by itself? It does wherever the
   * image reader is there already: on computers, and on a phone once a file
   * needed it. A phone isn't made to download it (16 MB) just for this.
   */
  scansDeeper(f: BatchFile): boolean {
    return this.askedDeeper.has(f.id) || readerComesEarly() || this.state.files.some((x) => x.reading.ocr.status === 'done');
  }

  scanDeeperNow() {
    this.askedDeeper.add(this.state.currentId);
    // Tells the screen: whether it runs isn't part of the file.
    this.set({});
    this.pump();
  }

  private wantsDeeper(f: BatchFile): boolean {
    const { finished, scan, ocr, deep } = f.reading;
    // Images that couldn't be read: the reader isn't there. "Try again" comes first.
    const stuck = ocr.status === 'running' || (ocr.status === 'error' && !ocr.hindiPages);
    return !f.problem && finished && scan.status === 'done' && !stuck && deep.status !== 'done' && deep.status !== 'failed' && this.scansDeeper(f);
  }

  /** Scans one file deeper, until it is done or something more useful comes up. Carries on from there later. */
  private async readDeeper(file: BatchFile) {
    const { id } = file;
    const controller = new AbortController();
    const { signal } = controller;
    this.deeper = { id, controller };
    let opened: OpenedPdf | null = null;
    try {
      // The file on screen is open already.
      const { doc, currentId } = this.state;
      const here = id === currentId ? doc : null;
      if (!here) opened = await this.open(file, signal);
      if (signal.aborted) return void opened?.close();
      const ctx = this.context(id, (here ?? opened)!, signal);
      const scan = lookDeeper({
        ...ctx,
        set: (change) => {
          ctx.set(change);
          this.stepAside();
        },
      }).finally(() => opened?.close());
      // A page takes seconds to read. What comes first doesn't wait for the one that was cut short.
      await Promise.race([scan, new Promise((stop) => signal.addEventListener('abort', stop, { once: true }))]);
    } catch {
      if (!signal.aborted) this.deepStatus(id, 'failed');
    } finally {
      if (this.file(id)?.reading.deep.status === 'running') this.deepStatus(id, 'waiting');
      this.deeper = null;
    }
  }

  /** Stops the deeper scan if something else should go first. */
  private stepAside() {
    if (!this.deeper) return;
    const next = this.nextJob();
    if (next && (next.file.id !== this.deeper.id || !next.deeper)) this.deeper.controller.abort();
  }

  private deepStatus(id: string, status: 'waiting' | 'failed') {
    const f = this.file(id);
    if (f) this.read(id, { deep: { ...f.reading.deep, status } });
  }

  /** Reads the files that aren't on screen, one at a time, nearest first. Then every file more deeply. */
  private pump() {
    if (this.pumping) this.stepAside();
    if (this.pumping || this.stopped) return;
    this.pumping = true;
    void (async () => {
      for (let job = this.nextJob(); job && !this.stopped; job = this.nextJob()) {
        await backgroundTurn();
        await (job.deeper ? this.readDeeper(job.file) : this.readBehind(job.file));
      }
      this.pumping = false;
    })();
  }

  private nextJob(): { file: BatchFile; deeper: boolean } | undefined {
    const { files, currentId, doc } = this.state;
    const at = files.findIndex((f) => f.id === currentId);
    const front = files[at];
    // The file on screen first: opened and its text read, or known to be stuck.
    if (!front.problem && (!doc || front.reading.scan.status === 'scanning')) return undefined;
    const others = [...files.slice(at + 1), ...files.slice(0, at)];
    // First a quick pass, so every preview, locked file and text suggestion
    // shows up early. Then codes and images, once the file on screen is done.
    const quick = others.find((f) => (isLocked(f) ? this.hasNewPasswords(f.id) : !f.problem && f.reading.scan.status === 'scanning'));
    if (quick) return { file: quick, deeper: false };
    if (!front.problem && !front.reading.finished) return undefined;
    // Short files first, so one very long file doesn't hold up all the rest.
    const pages = (f: BatchFile) => f.info?.pageCount ?? 0;
    const shortest = (list: BatchFile[]) => list.sort((a, b) => pages(a) - pages(b))[0];
    const unread = shortest(others.filter((f) => !f.problem && !f.reading.finished));
    if (unread) return { file: unread, deeper: false };
    // Everything is read. The deeper scan, of the file on screen first. "Try again" on its images comes before that.
    if (front.reading.ocr.status === 'running') return undefined;
    const deeper = this.wantsDeeper(front) ? front : shortest(others.filter((f) => this.wantsDeeper(f)));
    return deeper && { file: deeper, deeper: true };
  }

  private async readBehind(file: BatchFile) {
    const { id } = file;
    const controller = new AbortController();
    const { signal } = controller;
    this.back = { id, controller };
    let doc: OpenedPdf | null = null;
    try {
      doc = await this.open(file, signal);
      if (signal.aborted) return;
      this.patch(id, { info: doc.info, problem: undefined });
      const quick = file.reading.scan.status === 'scanning';
      const ctx = this.context(id, doc, signal);
      await readText(ctx);
      if (!signal.aborted) await this.refreshPreview(id, doc);
      const front = this.current;
      const busy = !front.problem && !front.reading.finished;
      const slow = this.file(id)?.reading.scan.status === 'done' && needsImageReader(this.file(id)!.reading);
      if (signal.aborted || (quick && (busy || slow))) return;
      await readAll(ctx);
      if (!signal.aborted) this.afterReading(id);
    } catch (err) {
      if (signal.aborted) return;
      this.patch(id, { problem: err instanceof LoadError ? err.kind : 'unknown' });
    } finally {
      await doc?.close();
      this.back = null;
    }
  }

  private afterReading(id: string) {
    const f = this.file(id);
    if (!f) return;
    if (!f.touched) this.patch(id, { same: findSameSpots(f, this.layouts()) });
    this.offerLayout();
    if (this.file(id)!.bulk === 'waiting') this.redactBehind(id);
  }

  // ── Boxes and suggestions ─────────────────────────────────────────────

  /** Everything suggested in a file, each detail once. */
  suggestions(f: BatchFile): Suggestions {
    const ready = this.listed.get(f);
    if (ready) return ready;
    let found = this.found.get(f.reading);
    if (!found) this.found.set(f.reading, (found = detected(f.reading)));
    const accepted = acceptedIds(f);
    const list = combine(found, f.same, (id) => accepted.has(id) || f.rejected.has(id));
    // The deeper scan can come across something the person has boxed themselves by then.
    const boxed = (c: DetectionCandidate) => {
      if (!isLate(c) || accepted.has(c.id) || f.rejected.has(c.id)) return false;
      const here = f.redactions.present.boxes.filter((b) => b.page === c.page).map((b) => b.rect);
      return c.rects.every((r) => coveredShare(r, here) >= 0.9);
    };
    list.list = list.list.filter((c) => !boxed(c));
    this.listed.set(f, list);
    return list;
  }

  pending(f: BatchFile): DetectionCandidate[] {
    const accepted = acceptedIds(f);
    return this.suggestions(f).list.filter((c) => !accepted.has(c.id) && !f.rejected.has(c.id));
  }

  /**
   * Suggestions still worth a look. After "Redact all files", the kinds the
   * person chose to leave visible have been decided for the other files too.
   */
  toReview(f: BatchFile): DetectionCandidate[] {
    const pending = this.pending(f);
    if (f.bulk !== 'done' || pending.length === 0) return pending;
    const kept = this.keptKinds();
    return pending.filter((c) => c.category === 'layout' || !kept.has(c.category));
  }

  /**
   * Kinds of detail the person said to keep, in the files they worked on. A
   * kind they also hid somewhere isn't one of them: "account or member number"
   * can be a staff number to keep and a bank account to hide.
   */
  keptKinds(): Set<string> {
    const kept = new Set<string>();
    const hidden = new Set<string>();
    for (const f of this.state.files) {
      if (!f.touched) continue;
      const accepted = acceptedIds(f);
      for (const c of this.suggestions(f).list) {
        if (f.rejected.has(c.id)) kept.add(c.category);
        else if (accepted.has(c.id)) hidden.add(c.category);
      }
    }
    return new Set([...kept].filter((k) => !hidden.has(k)));
  }

  edit(id: string, action: RedactionAction) {
    const f = this.file(id);
    if (!f) return;
    const redactions = redactionReducer(f.redactions, action);
    if (redactions === f.redactions) return;
    if (action.type === 'select') return this.patch(id, { redactions });
    const pagesOnly = action.type === 'turnPage' || action.type === 'setRemoved';
    this.patch(id, { redactions, saved: false, touched: f.touched || !pagesOnly });
    if (!pagesOnly) this.learnSoon();
    const { doc, currentId, files } = this.state;
    if (doc && id === currentId && files.length > 1) void this.refreshPreview(id, doc);
  }

  accept(id: string, list: DetectionCandidate[]) {
    this.setRejected(id, (r) => list.forEach((c) => r.delete(c.id)));
    // One undo step for the whole batch.
    this.edit(id, { type: 'addMany', rects: boxesFor(list) });
  }

  /** Redacts places the person searched for. A suggestion one of them covers is settled with it. */
  acceptFound(id: string, places: DetectionCandidate[]) {
    const f = this.file(id);
    if (!f) return;
    const on = (page: number, list: DetectionCandidate[]) => list.filter((c) => c.page === page).flatMap((c) => c.rects);
    const settled = this.pending(f).filter((c) => c.rects.every((r) => coveredShare(r, on(c.page, places)) >= 0.9));
    const rest = places.filter((p) => !p.rects.every((r) => coveredShare(r, on(p.page, settled)) >= 0.9));
    this.accept(id, [...settled, ...rest]);
  }

  /** Takes the boxes made from a suggestion off again. It goes back to being a suggestion. */
  unaccept(id: string, c: DetectionCandidate) {
    const f = this.file(id);
    if (f) this.edit(id, { type: 'removeMany', ids: f.redactions.present.boxes.flatMap((b) => (b.detectionId === c.id ? [b.id] : [])) });
  }

  /** "Redact All": everything suggested in the file on screen, and only there. */
  redactAll() {
    const { id } = this.current;
    const before = new Set(this.current.redactions.present.boxes.map((b) => b.id));
    const earlier = this.allBoxes(this.current);
    this.accept(id, this.pending(this.current));
    this.patch(id, { allBoxes: [...earlier, ...this.current.redactions.present.boxes.flatMap((b) => (before.has(b.id) ? [] : [b.id]))] });
    this.finishCurrent();
  }

  /** Boxes still there that "Redact All" made in this file, or "Redact all files" did. */
  allBoxes(f: BatchFile): string[] {
    const ids = new Set([...f.allBoxes, ...(this.state.sweep?.boxIds[f.id] ?? [])]);
    return f.redactions.present.boxes.flatMap((b) => (ids.has(b.id) ? [b.id] : []));
  }

  /** Takes "Redact All" back in the file on screen. Boxes made any other way stay. */
  undoAll() {
    this.edit(this.current.id, { type: 'removeMany', ids: this.allBoxes(this.current) });
  }

  reject(id: string, c: DetectionCandidate) {
    this.setRejected(id, (r) => r.add(c.id));
    this.patch(id, { touched: true });
    this.learnSoon();
  }

  unreject(id: string, c: DetectionCandidate) {
    this.setRejected(id, (r) => r.delete(c.id));
    this.learnSoon();
  }

  private setRejected(id: string, change: (r: Set<string>) => void) {
    const f = this.file(id);
    if (!f) return;
    const rejected = new Set(f.rejected);
    change(rejected);
    if (rejected.size !== f.rejected.size) this.patch(id, { rejected });
  }

  markSaved(id: string) {
    this.patch(id, { saved: true });
  }

  // ── Learning ──────────────────────────────────────────────────────────

  private layouts = (): Layout[] => (this.state.learned.length ? this.state.learned : this.state.picked ? [this.state.picked] : []);

  private learnSoon() {
    if (this.state.files.length === 1) return; // nothing to suggest it in
    clearTimeout(this.learnTimer);
    this.learnTimer = setTimeout(() => this.learnNow(), LEARN_AFTER_MS);
  }

  /** Learns again from every file the person worked on, then looks for the same spots in the rest. */
  private learnNow() {
    clearTimeout(this.learnTimer);
    const { files, picked, currentId } = this.state;
    const examples = files.flatMap((f) => (f.touched ? (exampleOf(f, this.pending(f)) ?? []) : []));
    const learned = learnFrom(picked ? [picked] : [], examples);
    const layouts = learned.length ? learned : picked ? [picked] : [];
    this.set({
      learned,
      files: files.map((f) => (f.touched || f.id === currentId || !f.reading.finished ? f : { ...f, same: findSameSpots(f, layouts) })),
    });
  }

  /** The person is done with this file for now: learn from it, and a layout can be offered. */
  finishCurrent() {
    const f = this.current;
    if (!f.touched || f.redactions.present.boxes.length === 0) return;
    this.learnNow();
    this.finished = true;
    this.offerLayout();
  }

  /** A layout is worth offering once another open file turns out to look like the ones that are done. */
  private offerLayout() {
    const { layoutReady, learned, files } = this.state;
    if (this.finished && !layoutReady && learned.length && files.some((f) => !f.touched && f.same)) this.set({ layoutReady: true });
  }

  /** Does a saved layout fit the file on screen? */
  private checkFit() {
    const { picked, savedLayouts } = this.state;
    const f = this.current;
    const fits = !picked && savedLayouts.length && f.reading.finished ? (bestMatch(savedLayouts, pageWordsOf(f))?.layout ?? null) : null;
    if (fits !== this.state.fits) this.set({ fits });
  }

  /** Suggest a saved layout's spots in every file it fits, starting with this one. Returns how many it fits. */
  pick(layout: Layout | null): number {
    this.set({ picked: layout, fits: null });
    this.learnNow();
    const f = this.current;
    if (f.reading.finished) this.patch(f.id, { same: findSameSpots(f, this.layouts()) });
    this.checkFit();
    return this.state.files.filter((x) => x.same).length;
  }

  /** What would be saved from the file on screen: the layout it belongs to. Null if there's nothing to learn yet. */
  layoutToSave(): Layout | null {
    this.learnNow();
    const { learned } = this.state;
    return bestMatch(learned, pageWordsOf(this.current))?.layout ?? learned[learned.length - 1] ?? null;
  }

  /** Saves it on this device under a name. Null if there's too little to recognise, or no room. */
  save(name: string): Layout | null {
    const layout = this.layoutToSave();
    // Without the form's own words there is nothing to recognise it by later.
    const words = layout && Object.values(withoutDetails(layout).pages).reduce((n, p) => n + p.marks.length, 0);
    const saved = layout && words && words >= FEWEST_MARKS ? saveLayout(name, layout) : null;
    if (saved) this.set({ savedLayouts: loadLayouts() });
    return saved;
  }

  rename(id: string, name: string) {
    renameLayout(id, name);
    this.set({ savedLayouts: loadLayouts() });
  }

  forget(id: string) {
    deleteLayout(id);
    const { picked, fits } = this.state;
    this.set({ savedLayouts: loadLayouts(), picked: picked?.id === id ? null : picked, fits: fits?.id === id ? null : fits });
  }

  // ── Redact all files ──────────────────────────────────────────────────

  /**
   * What the person has already settled on for this file, if suggestions are
   * still open beside it: the boxes they made, or the layout they're using.
   * The message after "Redact all files" then offers to hide only those.
   */
  chosenHere(): { spots: number; layout?: string } | null {
    const f = this.current;
    const { same } = this.suggestions(f);
    const pending = this.pending(f);
    const { picked } = this.state;
    const fromLayout = picked && f.same ? pending.filter((c) => same.get(c.id) === true) : [];
    const spots = f.redactions.present.boxes.length + fromLayout.length;
    return spots > 0 && pending.length > fromLayout.length ? { spots, ...(picked && f.same ? { layout: picked.name } : {}) } : null;
  }

  /**
   * Blacks out everything suggested in every open file, whether or not the
   * files look alike. What the person chose to ignore stays visible.
   * `onlyChosen`: only what the person chose here (see chosenHere), in this
   * file and the ones like it. The other suggestions stay visible.
   */
  redactAllFiles({ onlyChosen = false } = {}) {
    const here = this.current;
    const before = new Set(here.redactions.present.boxes.map((b) => b.id));
    const chosen = onlyChosen ? null : this.chosenHere();
    const { same } = this.suggestions(here);
    const pending = this.pending(here);
    const hide = onlyChosen ? (this.state.picked ? pending.filter((c) => same.get(c.id) === true) : []) : pending;
    const keep = pending.filter((c) => !hide.includes(c)).map((c) => c.id);
    this.accept(here.id, hide);
    this.setRejected(here.id, (r) => keep.forEach((id) => r.add(id)));
    this.patch(here.id, { touched: true });
    this.finishCurrent();
    this.swept = { id: here.id, ids: new Set(hide.map((c) => c.id)) };
    const added = this.current.redactions.present.boxes.flatMap((b) => (before.has(b.id) ? [] : [b.id]));
    this.set({ sweep: { at: Date.now(), onlyChosen, chosen, boxIds: { [here.id]: added }, ...(keep.length ? { kept: { id: here.id, ids: keep } } : {}) } });
    // Still being read: what turns up later in this file is part of "all" too.
    if (!onlyChosen && !here.problem && !here.reading.finished) this.patch(here.id, { bulk: 'waiting' });
    const { files, currentId } = this.state;
    const at = files.findIndex((f) => f.id === currentId);
    // Down the previews from this file on, then the ones before it.
    const others = [...files.slice(at + 1), ...files.slice(0, at)].filter((f) => !f.problem || isLocked(f));
    others.forEach((f, i) => {
      this.patch(f.id, { sweep: i + 1, sweepOf: others.length, bulk: 'waiting' });
      if (f.reading.finished) this.redactBehind(f.id);
    });
  }

  private redactBehind(id: string) {
    const { sweep } = this.state;
    const f = this.file(id);
    if (!f || !sweep) return;
    const alike = !!f.same || f.touched;
    if (sweep.onlyChosen && !alike) return this.patch(id, { bulk: 'different' });
    const { same } = this.suggestions(f);
    const kinds = f.same?.kinds ?? this.state.learned.flatMap((l) => l.kinds);
    // In files like the ones the person worked on, a kind they kept there stays visible here too.
    const kept = alike ? this.keptKinds() : new Set<string>();
    const boxes = boxesFor(
      this.pending(f).filter((c) => {
        if (this.swept?.id === id && this.swept.ids.has(c.id)) return false;
        if (same.get(c.id) === true) return true;
        if (sweep.onlyChosen) return kinds.includes(c.category);
        // A spot that is only a guess, with nothing found there, stays outlined for the person to decide.
        return c.category !== 'layout' && !kept.has(c.category);
      }),
    );
    this.patch(id, {
      bulk: 'done',
      redactions: redactionReducer(f.redactions, { type: 'addMany', rects: boxes }),
      ...(boxes.length ? { saved: false, looked: id === this.state.currentId } : {}),
    });
    this.set({ sweep: { ...sweep, boxIds: { ...sweep.boxIds, [id]: [...(sweep.boxIds[id] ?? []), ...boxes.map((b) => b.id)] } } });
  }

  /** Takes back the last "Redact all files", in every file. */
  undoAllFiles() {
    const { sweep, files } = this.state;
    if (!sweep) return;
    this.set({
      sweep: null,
      files: files.map((f) => {
        const ids = sweep.boxIds[f.id] ?? [];
        const kept = sweep.kept?.id === f.id ? sweep.kept.ids : [];
        const rejected = kept.length ? new Set([...f.rejected].filter((id) => !kept.includes(id))) : f.rejected;
        return { ...f, rejected, bulk: 'none', sweep: 0, redactions: redactionReducer(f.redactions, { type: 'removeMany', ids }), saved: ids.length ? false : f.saved };
      }),
    });
    this.learnSoon();
  }
}

/** Found by the deeper scan, so perhaps after the person thought they were done. */
export const isLate = (c: DetectionCandidate) => c.id.startsWith('deep');

const needsImageReader = (r: Reading) => {
  if (r.scan.status !== 'done') return false;
  const { pageText, alsoReadAsPicture } = r.scan.result;
  return pageText.some((s, i) => s !== 'has-text' || alsoReadAsPicture?.[i] || readableImages(r, i).length > 0);
};

const boxesFor = (list: DetectionCandidate[]): RedactionRect[] =>
  list.flatMap((c) => c.rects.map((rect) => ({ id: newId(), page: c.page, rect, source: 'detection' as const, detectionId: c.id })));

function newFile(source: File, number: number): BatchFile {
  return {
    id: newId(),
    number,
    name: source.name,
    source,
    wrongTries: 0,
    reading: NOT_READ,
    same: null,
    redactions: initialRedactionState,
    rejected: new Set(),
    looked: false,
    touched: false,
    bulk: 'none',
    allBoxes: [],
    sweep: 0,
    sweepOf: 0,
    saved: false,
  };
}

/** After "Redact all files": something here may not be covered, so the person should look. */
export function needsLook(batch: Batch, f: BatchFile): boolean {
  if (f.bulk !== 'done' || f.looked) return false;
  const r = f.reading;
  if (r.scan.status !== 'done') return true;
  const unread = r.unread.length > 0 || r.scan.result.pageText.includes('error') || r.ocr.status === 'error' || r.barcodes.status !== 'done';
  if (unread || (f.info?.pageCount ?? 0) > (r.scan.result.words?.length ?? 0)) return true;
  // A spot we weren't sure of, or a kind of detail that wasn't in the file they
  // redacted. A kind they chose to keep there isn't worth stopping for.
  return batch.toReview(f).length > 0;
}
