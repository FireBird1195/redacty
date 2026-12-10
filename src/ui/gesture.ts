/**
 * Shared between the page scroller and the drawing layers: true while two
 * fingers are on the screen. A pinch zooms; it must never also draw a box
 * with the first finger.
 */
export const gesture = { pinching: false };
