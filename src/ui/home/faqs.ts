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
      'PDFs, Word files (.docx) and photos (JPG, PNG, WebP or HEIC from an iPhone). Photos and Word files are turned into a PDF on your device first, so you always get back a redacted PDF.',
      "Pick several photos at once, like the front and back of a card, and they become one file with a page each. The photo's location and camera details are left out. Word files may look a little different from Word: fonts can change, and comments, tracked changes and hidden text are left out. Old .doc files: save them as .docx or PDF first.",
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
    a: ["Type it in when asked. It's used only to open the file on your device. The clean copy won't have a password, so share it with care."],
  },
];
