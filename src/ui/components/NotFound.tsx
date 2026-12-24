import { BlackedOutDrawing } from '../home/Illustrations';
import { BIG_BUTTON, StrayPage } from './StrayPage';

/** The 404 page. Built as plain HTML (scripts/prerender.mjs), so it needs no script to run. */
export function NotFound() {
  return (
    <StrayPage
      tag="Exhibit 404 · Missing page"
      title="This page has been redacted."
      stamp="Not found"
      art={<BlackedOutDrawing className="w-full" />}
      action={
        <a href="/" className={BIG_BUTTON}>
          Back to the start
        </a>
      }
      note="We checked under the black box. There's nothing there. That's rather the point of us."
    >
      <p>Kidding. We only black out what you ask us to. This address just doesn't lead anywhere: the link may be old, or a letter went missing.</p>
    </StrayPage>
  );
}
