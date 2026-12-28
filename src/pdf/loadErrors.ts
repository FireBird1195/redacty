import type { LoadError } from '../types/pdf';

// Kept apart from load.ts so the start screen can show errors without
// downloading the PDF engine.
/** Plain-English messages for every load error. Shown directly in the UI. */
export function describeLoadError(kind: LoadError['kind']): { title: string; detail: string } {
  switch (kind) {
    case 'empty-file':
      return { title: 'This file is empty', detail: 'Choose a PDF that has content in it.' };
    case 'too-large':
      return {
        title: 'This file is too large',
        detail: 'Redacty supports PDFs up to 50 MB, so your browser does not run out of memory.',
      };
    case 'not-pdf':
      return {
        title: "This doesn't look like a PDF",
        detail: 'Redacty opens PDFs, Word files (.docx) and photos (JPG, PNG, WebP, HEIC). For other files, save them as PDF first.',
      };
    case 'docx-unreadable':
      return {
        title: "This Word file can't be read",
        detail: 'It may be damaged. Open it in Word or Google Docs and save it as PDF, then open that.',
      };
    case 'old-word':
      return {
        title: 'This is an older Word file (.doc)',
        detail: 'Redacty opens the newer kind. Open it in Word or Google Docs, save it as .docx or PDF, then open that.',
      };
    case 'locked-word':
      return {
        title: 'This Word file is locked with a password',
        detail: "Redacty can't unlock Word files. Open it in Word, save a copy as PDF, then open that.",
      };
    case 'image-unreadable':
      return {
        title: "This photo can't be read",
        detail: 'The browser could not open the picture. It may be damaged. Try saving it again as JPG or PNG.',
      };
    case 'too-many-pages':
      return { title: 'Too many pages', detail: 'Redacty supports up to 100 pages (or 100 photos). Split the file and try again.' };
    case 'password-required':
      return { title: 'This PDF is password-protected', detail: 'Enter its password to open it. The password stays on your device.' };
    case 'password-incorrect':
      return { title: 'That password is incorrect', detail: 'Check the password and try again.' };
    case 'corrupt':
      return { title: "This PDF can't be read", detail: 'The file may be damaged or incomplete. Try re-saving it from the original app.' };
    case 'cancelled':
      return { title: 'Cancelled', detail: 'Loading was cancelled.' };
    default:
      return { title: "This PDF couldn't be opened", detail: "The browser stopped while reading it. Open it again; if that fails, re-save it from the app it came from." };
  }
}
