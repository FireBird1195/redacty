/** The person asked their device for less motion. CSS checks this by itself; this is for motion started from code. */
export const prefersStill = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
