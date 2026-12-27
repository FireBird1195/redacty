import { PDFDict, PDFDocument, PDFName } from '@cantoo/pdf-lib';

/**
 * Builds the output PDF from scratch.
 *
 * The new document is created empty. We never load or copy the original
 * PDF into it, so none of its text, fonts, metadata, annotations, form
 * fields, attachments, bookmarks or scripts can come along.
 * Each page is a single image the same size as the original page.
 */
export async function createOutputDocument() {
  // updateMetadata: false stops pdf-lib from writing its own Producer,
  // Creator and timestamps. We set only a neutral Producer below.
  const doc = await PDFDocument.create({ updateMetadata: false });
  doc.setProducer('Redacty');
  return doc;
}

export async function addImagePage(doc: PDFDocument, jpegBytes: Uint8Array, widthPt: number, heightPt: number) {
  const image = await doc.embedJpg(jpegBytes);
  const page = doc.addPage([widthPt, heightPt]);
  page.drawImage(image, { x: 0, y: 0, width: widthPt, height: heightPt });
}

/** A sheet of paper with photos on it. Places are measured from the top left. */
export async function addPhotosPage(doc: PDFDocument, widthPt: number, heightPt: number, photos: { jpeg: Uint8Array; at: { x: number; y: number; width: number; height: number } }[]) {
  const page = doc.addPage([widthPt, heightPt]);
  for (const { jpeg, at } of photos) {
    page.drawImage(await doc.embedJpg(jpeg), { x: at.x, y: heightPt - at.y - at.height, width: at.width, height: at.height });
  }
}

/**
 * pdf-lib adds an empty font list and an empty annotation list to every page
 * it creates. They're harmless, but removing them keeps the output minimal and
 * lets our checks be strict: the final file must contain no /Font and no
 * /Annots at all.
 */
function stripEmptyPageEntries(doc: PDFDocument) {
  for (const page of doc.getPages()) {
    page.node.delete(PDFName.of('Annots'));
    const resources = page.node.Resources();
    if (resources instanceof PDFDict) {
      for (const key of ['Font', 'ExtGState']) {
        const entry = resources.get(PDFName.of(key));
        if (entry instanceof PDFDict && entry.keys().length === 0) resources.delete(PDFName.of(key));
      }
    }
  }
}

export async function saveOutput(doc: PDFDocument): Promise<Uint8Array> {
  stripEmptyPageEntries(doc);
  // Object streams off: a plainer file structure that is easy to inspect
  // with any tool, which helps users and testers audit the output.
  return doc.save({ useObjectStreams: false });
}
