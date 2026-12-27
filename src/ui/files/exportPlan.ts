/**
 * What the person chose on the Export screen, and what comes out of it. The
 * choices are kept while the files are open, so going back to check a page
 * doesn't lose them. Nothing here is ever stored.
 */
import type { Batch } from '../../batch/Batch';
import { isBare, isStuck, isUnseen, isWaiting, usualPick } from '../../batch/downloads';
import { pagesToExport, shapeOf, type PageRef } from '../../batch/makeFile';
import type { BatchFile } from '../../batch/types';
import { formatOf, outputNames, tidyFileName } from '../../export/outputName';
import { layOut, usualSetup, type PageSetup, type Sheet } from '../../export/pageSetup';
import type { ExportQuality, OutputFormat } from '../../types/export';
import { keyOf } from './usePagePictures';

export interface ExportPlan {
  /** Several files: one PDF, or a file each. Unset until the person says. */
  as?: 'one' | 'separate';
  photosAsPdf: boolean;
  /** Pages in the person's order, by key. Pages not in it come after. */
  order: string[];
  /** Pages left out of the PDF, by key. */
  left: ReadonlySet<string>;
  /** Files ticked or unticked by hand, when each comes back on its own. */
  ticked: Readonly<Record<string, boolean>>;
  /** Only what the person changed; the rest follows what's being exported. */
  setup: Partial<PageSetup>;
  quality: ExportQuality;
  name?: string;
  keepNames: boolean;
  toFolder: boolean;
}

export const FRESH_PLAN: ExportPlan = { photosAsPdf: false, order: [], left: new Set(), ticked: {}, setup: {}, quality: 'balanced', keepNames: false, toFolder: false };

export interface Outcome {
  as: 'one' | 'separate';
  /** The left side shows the pages of one PDF, rather than a tile for each file. */
  asPages: boolean;
  /** Files that open. */
  usable: BatchFile[];
  stuck: BatchFile[];
  /** Files with something in what comes out. */
  included: BatchFile[];
  /** One PDF: its pages, and the ones left out. */
  pages: PageRef[];
  leftOut: PageRef[];
  sheets: Sheet[];
  setup: PageSetup;
  /** What each finished file is. One PDF: a single entry. */
  formats: OutputFormat[];
  names: string[];
  /** The suggested name, when there is one file. */
  name: string;
  /** For the notice. */
  bare: BatchFile[];
  undecided: BatchFile[];
  unseen: BatchFile[];
  waiting: BatchFile[];
}

export function workOut(batch: Batch, files: BatchFile[], plan: ExportPlan): Outcome {
  const stuck = files.filter(isStuck);
  const usable = files.filter((f) => !isStuck(f));
  const photosOnly = usable.length > 0 && usable.every((f) => f.photo);
  // Several photos are nearly always wanted together; anything else, apart.
  const as = files.length > 1 ? (plan.as ?? (photosOnly && usable.length > 1 ? 'one' : 'separate')) : 'separate';
  const single = files.length === 1 ? files[0] : null;
  const asPages = as === 'one' || (!!single && formatOf(single, plan.photosAsPdf) === 'pdf');

  let included: BatchFile[];
  let pages: PageRef[] = [];
  let leftOut: PageRef[] = [];
  if (asPages) {
    const all = usable.flatMap(pagesToExport);
    const byKey = new Map(all.map((p) => [keyOf(p), p]));
    const known = plan.order.flatMap((k) => byKey.get(k) ?? []);
    const inOrder = new Set(known);
    const sorted = [...known, ...all.filter((p) => !inOrder.has(p))];
    pages = sorted.filter((p) => !plan.left.has(keyOf(p)));
    leftOut = sorted.filter((p) => plan.left.has(keyOf(p)));
    const ids = new Set(pages.map((p) => p.id));
    // Not read yet: its pages aren't known, but it will be in there.
    included = usable.filter((f) => ids.has(f.id) || !f.info);
  } else {
    const usual = new Set(usualPick(files));
    included = usable.filter((f) => plan.ticked[f.id] ?? usual.has(f));
  }

  const shapes = pages.map((p) => shapeOf(batch.file(p.id)!, p.page));
  const usualOne = as === 'one' ? usualSetup(shapes) : usualSetup([]);
  const setup = { ...usualOne, ...plan.setup };
  const formats: OutputFormat[] = as === 'one' ? ['pdf'] : included.map((f) => formatOf(f, plan.photosAsPdf));
  const names = outputNames(included, plan.keepNames, plan.photosAsPdf);
  const name = as === 'one' ? (photosOnly ? 'redacted-photos.pdf' : 'redacted-files.pdf') : single ? (single.photo ? tidyFileName('redacted-photo', formats[0]) : tidyFileName('')) : (names[0] ?? '');
  return {
    as,
    asPages,
    usable,
    stuck,
    included,
    pages,
    leftOut,
    sheets: asPages ? layOut(shapes, setup) : [],
    setup,
    formats,
    names,
    name,
    bare: included.filter((f) => f.info && isBare(f)),
    undecided: included.filter((f) => batch.pending(f).length > 0),
    unseen: included.filter(isUnseen),
    waiting: included.filter(isWaiting),
  };
}

/** Moves one page to sit before another (or last, with null). */
export function moved(pages: PageRef[], from: string, before: string | null): string[] {
  const keys = pages.map(keyOf).filter((k) => k !== from);
  keys.splice(before === null ? keys.length : keys.indexOf(before), 0, from);
  return keys;
}
