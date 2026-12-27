/** Makes one finished file out of the set: a photo, or a PDF of any pages and photos in it. Every export comes through here. */
import { displayedSizePt } from '../geometry/viewport';
import type { PhotoToRedact } from '../export/photo';
import type { PageSetup, Shape } from '../export/pageSetup';
import type { OpenedPdf } from '../pdf/load';
import { NO_EDIT } from '../state/redactionReducer';
import { PHOTO_LONGEST, type ExportProgress, type ExportQuality, type ExportResult, type OutputFormat, type PhotoSize } from '../types/export';
import type { Batch } from './Batch';
import { shownPages } from './same';
import type { BatchFile } from './types';

/** A page of a file in the set. A photo is a file with one page. */
export interface PageRef {
  id: string;
  page: number;
}

export const keptPages = (f: BatchFile) => shownPages(f).filter((p) => !(f.redactions.present.pages[p.index] ?? NO_EDIT).removed);
export const pagesToExport = (f: BatchFile): PageRef[] => keptPages(f).map((p) => ({ id: f.id, page: p.index }));

export const boxesOn = (f: BatchFile, page: number) => f.redactions.present.boxes.filter((b) => b.page === page).map((b) => b.rect);

const isPhoto = (f: BatchFile) => f.convertedFrom === 'photo';

/** The photo itself, with its boxes and turn. */
export const photoBehind = (f: BatchFile): PhotoToRedact => ({ file: f.source, boxes: boxesOn(f, 0), rotation: shownPages(f)[0]?.rotation ?? 0 });

export const shapeOf = (f: BatchFile, page: number): Shape => ({ ...displayedSizePt(shownPages(f)[page]), photo: isPhoto(f) });

export interface FileToMake {
  pages: PageRef[];
  format: OutputFormat;
  setup: PageSetup;
  quality: ExportQuality;
  /** For a photo that stays a photo. */
  photoSize?: PhotoSize;
  grey?: boolean;
  /** Locks a PDF. A photo can't be locked. */
  password?: string;
  outputName?: string;
  signal: AbortSignal;
  onProgress: (p: ExportProgress) => void;
}

export async function makeFile(batch: Batch, { pages, format, setup, photoSize = 'full', grey = false, password, ...rest }: FileToMake): Promise<ExportResult> {
  if (format !== 'pdf') {
    const { exportRedactedPhoto } = await import('../export/photo');
    const { quality: _, ...options } = rest;
    return exportRedactedPhoto({ photo: { ...photoBehind(batch.file(pages[0].id)!), grey }, format, longest: PHOTO_LONGEST[photoSize], ...options });
  }
  // The PDF writer is only needed at export, so it's downloaded then.
  const { exportPdf, pagePiece, photoPiece } = await import('../export/combinedPdf');
  // One file open at a time, however many go in.
  let open: { id: string; doc: OpenedPdf; done: () => Promise<void> } | null = null;
  const close = async () => {
    const was = open;
    open = null;
    await was?.done();
  };
  const proxyOf = async (id: string) => {
    if (open?.id !== id) {
      await close();
      open = { id, ...(await batch.openForExport(id, rest.signal)) };
    }
    return open.doc.proxy;
  };
  const several = new Set(pages.map((p) => p.id)).size > 1;
  const pieces = pages.map(({ id, page }) => {
    const f = batch.file(id)!;
    if (isPhoto(f)) return photoPiece({ ...photoBehind(f), grey }, shapeOf(f, page), several ? `Photo ${f.number}` : 'This photo');
    return pagePiece(() => proxyOf(id), shownPages(f)[page], boxesOn(f, page), `page ${page + 1}${several ? ` of file ${f.number}` : ''}`, grey);
  });
  try {
    return await exportPdf({ pieces, setup, password, ...rest });
  } finally {
    await close();
  }
}
