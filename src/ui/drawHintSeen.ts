/**
 * Whether this visit's person has already drawn a box or tapped a yellow
 * suggestion on the page. Until they have, every file they open shows the
 * short how-to (DrawHint.tsx). Kept in memory only: nothing is stored.
 */
let learned = false;

export const hintLearned = () => learned;
export function markHintLearned() {
  learned = true;
}
