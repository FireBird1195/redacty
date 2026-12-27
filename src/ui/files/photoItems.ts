/** The photos that can go in one PDF, with their boxes and how far along each one is. */
import { useEffect, useState } from 'react';
import type { Batch } from '../../batch/Batch';
import { photoBehind } from '../../batch/exportOne';
import { drawPreview } from '../../batch/preview';
import { shownPages } from '../../batch/same';
import type { BatchFile } from '../../batch/types';
import type { PhotoToRedact } from '../../export/photo';
import { displayedSizePt } from '../../geometry/viewport';
import type { PDFDocumentProxy } from '../../pdf/pdfjs';
import type { PageInfo } from '../../types/pdf';

export interface PhotoItem {
  id: string;
  photo: PhotoToRedact;
  /** Width / height, the way up it will be. */
  aspect: number;
  /** A small picture of it, once drawn. */
  url?: string;
  /** Suggestions nobody has decided on. */
  pending: number;
  /** Boxes were added for the person, and they haven't looked since. */
  unseen: boolean;
  /** "Redact all files" hasn't reached it yet. */
  waiting: boolean;
}

function aspectOf(p: PageInfo): number {
  const { width, height } = displayedSizePt(p);
  return width / height;
}

/** The photos open side by side, each its own file. */
export const photoItems = (batch: Batch, files: BatchFile[]): PhotoItem[] =>
  files
    .filter((f) => f.photo && f.info && !f.problem)
    .map((f) => ({
      id: f.id,
      photo: photoBehind(f, 0),
      aspect: aspectOf(shownPages(f)[0]),
      url: f.preview?.url,
      pending: batch.pending(f).length,
      unseen: !f.looked && f.redactions.present.boxes.length > 0,
      waiting: f.bulk === 'waiting',
    }));

/** The photos in one open document, a page each. */
export function usePagePhotos(batch: Batch, file: BatchFile, proxy: PDFDocumentProxy, pages: PageInfo[], on: boolean): PhotoItem[] {
  const [urls, setUrls] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!on) return;
    let live = true;
    const made: string[] = [];
    void (async () => {
      for (const p of pages) {
        const drawn = await drawPreview(proxy, p);
        if (!drawn) continue;
        if (!live) return URL.revokeObjectURL(drawn.url);
        made.push(drawn.url);
        setUrls((u) => ({ ...u, [p.index]: drawn.url }));
      }
    })();
    return () => {
      live = false;
      made.forEach((u) => URL.revokeObjectURL(u));
      setUrls({});
    };
    // Drawn afresh each time it opens; the pages can't change while it's open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, proxy]);
  if (!on) return [];
  const pending = batch.pending(file);
  return pages.map((p) => ({
    id: String(p.index),
    photo: photoBehind(file, p.index),
    aspect: aspectOf(p),
    url: urls[p.index],
    pending: pending.filter((c) => c.page === p.index).length,
    unseen: false,
    waiting: false,
  }));
}
