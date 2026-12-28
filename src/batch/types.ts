import type { SelectableWord } from '../geometry/textSelect';
import type { Layout } from '../layouts/types';
import type { OpenedPdf } from '../pdf/load';
import type { RedactionState } from '../state/redactionReducer';
import type { BarcodeScanState } from '../state/barcodeScan';
import type { DetectionCandidate, ScanResult } from '../types/detection';
import type { LoadedDocument, LoadErrorKind, Rotation } from '../types/pdf';

/**
 * The files being worked on, one or many. A single file is a set of one, so
 * there is one way of opening, reading and keeping work, not two.
 */
export type ScanState =
  | { status: 'scanning'; done: number; total: number }
  | { status: 'done'; result: ScanResult }
  | { status: 'error' };

export type OcrState =
  | { status: 'idle' }
  | {
      status: 'running';
      done: number;
      total: number;
      loadingEngine: boolean;
      /** Bytes of the reader downloaded so far, while it's being fetched. */
      download?: { loaded: number; total: number };
      /** How far into the current page (0-1). */
      within?: number;
      /** Estimated seconds left, once a page has been timed. */
      secondsLeft?: number;
      /** Suggestions added so far in this pass. */
      foundSoFar?: number;
    }
  | { status: 'done'; found: number; areas: number }
  | { status: 'error'; message: string; offline?: boolean; /** Pages read, but not their Hindi: that part of the reader didn't download. */ hindiPages?: readonly number[] };

/**
 * The deeper scan: every page read again as a picture, after the other checks.
 * It runs behind the person's back, so nothing ever waits for it.
 */
export interface DeepState {
  /** waiting: its turn hasn't come (or it was put aside halfway). failed: the image reader couldn't be used. */
  status: 'waiting' | 'running' | 'done' | 'failed';
  /** Which look at the pages this is, from 0. Each draws them at another size. */
  look: number;
  /** Pages still to read in this look. Null before the first. */
  left: readonly number[] | null;
  /** Pages where this look found something new, so they get another one. */
  again: readonly number[];
  /** Suggestions it has added. */
  found: number;
}

/** What the automatic checks know about one file so far. */
export interface Reading {
  scan: ScanState;
  barcodes: BarcodeScanState;
  ocr: OcrState;
  ocrCandidates: DetectionCandidate[];
  /** Words the image reader found, by page. */
  ocrWords: Readonly<Record<number, SelectableWord[]>>;
  /** Pages with writing the image reader couldn't make out (handwriting, a language it doesn't know, a blurry scan). */
  unread: readonly number[];
  /** Pages read from a picture without their Hindi, because that part of the reader didn't download. Read again on "Try again". */
  withoutHindi: readonly number[];
  /** Every automatic check but the deeper scan has had its turn (even if one of them failed). */
  finished: boolean;
  deep: DeepState;
}

export interface BatchFile {
  id: string;
  /** Its place in the set, from 1. Kept when other files are removed. */
  number: number;
  /** The original's name, for the screen only. */
  name: string;
  source: File;
  convertedFrom?: 'photo' | 'word';
  /** A photo on its own, which can come back as a photo: the kind it comes back as. */
  photo?: 'jpg' | 'png';
  /** A photo's size in pixels, before any turn. */
  pixels?: { width: number; height: number };
  /** Why it isn't open. A password problem is a locked file; anything else can't be opened. */
  problem?: LoadErrorKind;
  /** Wrong passwords tried, so the popup can shake each time. */
  wrongTries: number;
  info?: LoadedDocument;
  /** A small picture of page 1, and the way up it was drawn. */
  preview?: { url: string; aspect: number; rotation: Rotation; bytes: number };
  reading: Reading;
  /** The same spots as in earlier files. */
  same: SameSpots | null;
  redactions: RedactionState;
  rejected: ReadonlySet<string>;
  /** The person has seen it since boxes were last added for them. */
  looked: boolean;
  /** The person decided something here themselves, so it's worth learning from. */
  touched: boolean;
  /** "Redact all files": waiting to be read, done, or skipped (only the chosen spots, and it's a different document). */
  bulk: 'none' | 'waiting' | 'done' | 'different';
  /** Boxes "Redact All" made in this file, for its undo. */
  allBoxes: readonly string[];
  /** Its place in the sweep down the previews. */
  sweep: number;
  sweepOf: number;
  /** A finished copy was saved, and nothing has changed since. */
  saved: boolean;
}

/** Where a layout's spots are in this file. */
export interface SameSpots {
  /** The saved layout's name, if they came from one. */
  name?: string;
  candidates: DetectionCandidate[];
  /** Candidate id: its label was found where expected. */
  sure: Readonly<Record<string, boolean>>;
  /** Kinds of detail that person redacts every time. */
  kinds: string[];
}

export interface BatchState {
  files: BatchFile[];
  currentId: string;
  /** The current file, open. Null while it's opening, locked or damaged. */
  doc: OpenedPdf | null;
  /** The current file was just unlocked, so its page comes into focus. */
  unlocked: boolean;
  /** Learned from the files done so far. In memory only. */
  learned: Layout[];
  /** A saved layout the person chose for this set. */
  picked: Layout | null;
  /** Saved layouts on this device. */
  savedLayouts: Layout[];
  /** A saved layout that fits the current file. */
  fits: Layout | null;
  /** The person has finished redacting a file, so a layout can be offered. */
  layoutReady: boolean;
  /** The last "Redact all files", for its message and its undo. `chosen`: what the person had settled on before it, if that was less than everything. `kept`: what was left visible in the file it started from. */
  sweep: { at: number; onlyChosen: boolean; chosen: { spots: number; layout?: string } | null; boxIds: Record<string, string[]>; kept?: { id: string; ids: string[] } } | null;
}
