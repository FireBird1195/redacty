/**
 * Runs at build time only (scripts/prerender.mjs), never in the browser.
 * Turns the start screen and the 404 page into plain HTML, so search engines,
 * AI assistants and slow phones get the words without waiting for the app.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import App from './App';
import { BRAND } from './brand';
import { NotFound } from './ui/components/NotFound';
import { FAQS } from './ui/home/faqs';

// The security policy blocks style="" written in HTML (React sets it another
// way), and the few on the start screen only time animations.
const toHtml = (el: React.ReactElement) => renderToStaticMarkup(el).replace(/ style="[^"]*"/g, '');

export const home = () => toHtml(<App />);
export const notFound = () => toHtml(<NotFound />);

/** What Redacty is, in the format search engines read (schema.org). Only things the page itself says. */
export const structuredData = (description: string) => ({
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'WebApplication',
      '@id': `${BRAND.url}#app`,
      name: BRAND.name,
      url: BRAND.url,
      description,
      image: `${BRAND.url}og-image.png`,
      applicationCategory: 'UtilitiesApplication',
      operatingSystem: 'Any (runs in the browser)',
      isAccessibleForFree: true,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'INR' },
      author: { '@type': 'Person', name: BRAND.maker, url: BRAND.linkedin },
    },
    {
      '@type': 'FAQPage',
      '@id': `${BRAND.url}#faq`,
      mainEntity: FAQS.map(({ q, a }) => ({
        '@type': 'Question',
        name: q,
        acceptedAnswer: { '@type': 'Answer', text: a.join(' ') },
      })),
    },
  ],
});
