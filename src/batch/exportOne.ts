/** Makes the redacted copy of one file, as a PDF or as a photo. The editor and "Download all" both come through here. */
import type { OpenedPdf } from '../pdf/load';
import type { ExportProgress, ExportQuality, ExportResult, OutputFormat } from '../types/export';
import type { PhotoToRedact } from '../export/photo';
import { NO_EDIT } from '../state/redactionReducer';
import { shownPages } from './same';
import type { BatchFile } from './types';

export const keptPages = (f: BatchFile) => shownPages(f).filter((p) => !(f.redactions.present.pages[p.index] ?? NO_EDIT).removed);

/** The photo behind a page, with that page's boxes and turn. Photos make one page each, in order. */
export const photoBehind = (f: BatchFile, page: number): PhotoToRedact => ({
  file: f.source[page],
  boxes: f.redactions.present.boxes.filter((b) => b.page === page).map((b) => b.rect),
  rotation: shownPages(f)[page]?.rotation ?? 0,
});

interface Options {
  format: OutputFormat;
  quality: ExportQuality;
  outputName?: string;
  signal: AbortSignal;
  onProgress: (p: ExportProgress) => void;
}

/** `open` gives the opened PDF; a photo coming back as a photo doesn't need it. */
export async function exportOne(f: BatchFile, open: () => Promise<OpenedPdf>, { format, quality, ...rest }: Options): Promise<ExportResult> {
  if (format !== 'pdf') {
    const { exportRedactedPhoto } = await import('../export/photo');
    return exportRedactedPhoto({ photo: photoBehind(f, 0), format, ...rest });
  }
  // The PDF writer is only needed at export, so it's downloaded then.
  const { exportRedactedPdf } = await import('../export/exportPipeline');
  const doc = await open();
  return exportRedactedPdf({
    proxy: doc.proxy,
    sourcePages: doc.info.pages,
    pages: keptPages(f).map((p) => ({ index: p.index, rotation: p.rotation })),
    boxes: f.redactions.present.boxes,
    quality,
    fileName: f.name,
    ...rest,
  });
}
