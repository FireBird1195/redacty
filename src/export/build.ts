import { PDFDict, PDFDocument, PDFName, PDFRef } from '@cantoo/pdf-lib';
import type { Place, Size } from './pageSetup';

/**
 * Builds the output PDF from scratch.
 *
 * The new document is created empty. We never load or copy the original
 * PDF into it, so none of its text, fonts, metadata, annotations, form
 * fields, attachments, bookmarks or scripts can come along.
 * Each page is made of pictures only: one of the whole page, or several laid
 * out on a sheet of paper.
 */
export async function createOutputDocument() {
  // updateMetadata: false stops pdf-lib from writing its own Producer,
  // Creator and timestamps. We set only a neutral Producer below.
  const doc = await PDFDocument.create({ updateMetadata: false });
  doc.setProducer('Redacty');
  return doc;
}

/** A sheet with one or more pictures on it. Places are measured from the top left. */
export async function addSheet(doc: PDFDocument, sheet: Size, pictures: { jpeg: Uint8Array; at: Place }[]) {
  const page = doc.addPage([sheet.width, sheet.height]);
  for (const { jpeg, at } of pictures) {
    page.drawImage(await doc.embedJpg(jpeg), { x: at.x, y: sheet.height - at.y - at.height, width: at.width, height: at.height });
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

/** What a password becomes before it's used. The same letters typed on another keyboard then match, as the PDF standard asks. */
export const plainPassword = (password: string) => password.normalize('NFKC');

/**
 * Locks a finished document with a password (AES-256) and saves it. The
 * document can't be used again afterwards: its pictures are now scrambled.
 */
export async function saveLocked(doc: PDFDocument, password: string): Promise<Uint8Array> {
  stripEmptyPageEntries(doc);
  // pdf-lib scrambles the pictures but not the producer's name, which readers
  // would then show as nonsense. A locked file goes without it.
  const { Info } = doc.context.trailerInfo;
  if (Info instanceof PDFRef) doc.context.delete(Info);
  doc.context.trailerInfo.Info = undefined;
  // Whoever has the password may do anything, printing included. It's one lock, not a set of rules.
  doc.encrypt({
    userPassword: plainPassword(password),
    permissions: { printing: 'highResolution', modifying: true, copying: true, annotating: true, fillingForms: true, contentAccessibility: true, documentAssembly: true },
  });
  // One object at a time, so the page can redraw between pictures.
  return doc.save({ useObjectStreams: false, objectsPerTick: 1 });
}

export async function saveOutput(doc: PDFDocument): Promise<Uint8Array> {
  stripEmptyPageEntries(doc);
  // Object streams off: a plainer file structure that is easy to inspect
  // with any tool, which helps users and testers audit the output.
  return doc.save({ useObjectStreams: false });
}
