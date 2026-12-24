/**
 * Brand settings in one place, so the product can be renamed without
 * touching any screen. Change these values and rebuild.
 */
export const BRAND = {
  name: 'Redacty',
  /** The public address, with the slash. Search engines and link previews need the full address. */
  url: 'https://redacty.tejaspande1195.workers.dev/',
  /** Who made it, and how to reach them. Shown in the footer. */
  maker: 'Tejas Pande',
  contactEmail: 'tejaspande1195@gmail.com',
  linkedin: 'https://in.linkedin.com/in/tejaspande24',
  /** Buy Me a Coffee page. Empty hides the cup icon in the top bar. */
  coffee: '',
  /** The home page heading. */
  headline: "Share what's needed. Nothing more.",
} as const;

/** A mailto link with a subject line, for "Contact me" and "Tell us what we missed". */
export const contactHref = (subject = `Hello from ${BRAND.name}`, body = '') =>
  `mailto:${BRAND.contactEmail}?subject=${encodeURIComponent(subject)}${body ? `&body=${encodeURIComponent(body)}` : ''}`;
