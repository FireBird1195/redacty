/**
 * Resource limits. These protect the user's browser (especially phones) from
 * running out of memory, and limit the damage a hostile PDF can do.
 * Values agreed in the Phase 1 spec, section 12.
 */
export const MAX_FILE_BYTES = 50 * 1024 * 1024; // 50 MB, for files people open (not finished exports)
export const MAX_PAGES = 100;

/** Files in one set. Only the one on screen stays open; the rest wait on disk. */
export const MAX_FILES = 100;

/** Saved Layouts look at this many pages of a file: headers and forms, not a long statement's every row. */
export const LAYOUT_PAGES = 20;

/**
 * Largest canvas we will allocate for on-screen rendering, in pixels.
 * iOS Safari refuses canvases above about 16.7 million pixels; we stay well
 * below that so several visible pages can coexist.
 */
export const MAX_CANVAS_PIXELS = 8_000_000;

/** Zoom bounds, as a multiple of "fit to width". */
export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 4;
