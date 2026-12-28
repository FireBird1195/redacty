import { BRAND } from '../../brand';

/**
 * The questions on the home page. Also given to search engines as structured
 * data (src/prerender.tsx), so both always say the same thing.
 * Each answer is a list of paragraphs.
 */
export const FAQS: { q: string; a: string[] }[] = [
  {
    q: 'Which files can I open?',
    a: [
      'PDFs, Word files (.docx) and photos (JPG, PNG, WebP or HEIC from an iPhone). PDFs and Word files come back as redacted PDFs. A photo comes back as a photo, or as a PDF if you prefer. PNG stays PNG, and the rest become JPG, which opens everywhere.',
      "A photo's location and camera details are left out. Word files may look a little different from Word: fonts can change, and comments, tracked changes and hidden text are left out. Old .doc files: save them as .docx or PDF first.",
    ],
  },
  {
    q: 'Can I redact many files at once?',
    a: [
      'Yes, up to 100. Pick them all together, and "Redact all files" hides what was found in every one of them. You can take it back in one press. Hide something yourself in one file, and Redacty suggests the same spot in the files that look like it. Then download them together.',
      'Save the layout, and the same boxes are suggested next time you open that kind of file.',
    ],
  },
  {
    q: 'Can I put several photos in one PDF?',
    a: [
      'Yes, like the front and back of a card. Open the photos together and press Export: they go into one PDF by default. PDFs and Word files can go in too. Pick the page size and how many go on each page (up to 9), and drag them into order. You see the pages before you make the file.',
    ],
  },
  {
    q: 'Does my file get uploaded anywhere?',
    a: [`No. Your browser opens it, right here. There's no ${BRAND.name} server to send it to, so your file never travels.`],
  },
  {
    q: 'Can someone remove the black box later?',
    a: ["No. Each page is turned into a picture with the black painted in, so there's nothing underneath to recover."],
  },
  { q: 'Do I need to sign up or pay?', a: ["No. It's free, with no account and no watermark."] },
  {
    q: 'Does it work on my phone?',
    a: ['Yes. Tap "Choose file", pick a PDF, Word file or photo, tap the yellow bits, then save. Very large files are happier on a laptop.'],
  },
  {
    q: 'Will it find everything by itself?',
    a: ['Not always. It spots the usual details and asks you first. Signatures, handwriting and odd layouts may need you to draw a box yourself.'],
  },
  {
    q: 'My PDF has a password. What now?',
    a: ["Type it in when asked. It's used only to open the file on your device. The clean copy won't have one unless you set a new one: when you export, open More options and choose to lock the PDF."],
  },
];
