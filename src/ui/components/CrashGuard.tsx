import { Component, type ReactNode } from 'react';
import { BRAND, contactHref } from '../../brand';
import { TornDrawing } from '../home/Illustrations';
import { BIG_BUTTON, StrayPage } from './StrayPage';

/**
 * Catches anything that breaks while drawing the app, which would otherwise
 * leave an empty page. That includes a part of the app that fails to
 * download, for example when the site was updated while this tab was open.
 * Nothing about the crash is sent anywhere.
 */
export class CrashGuard extends Component<{ children: ReactNode }, { crashed: boolean }> {
  state = { crashed: false };

  static getDerivedStateFromError() {
    return { crashed: true };
  }

  render() {
    return this.state.crashed ? <CrashScreen /> : this.props.children;
  }
}

/** The error's own words are never put in the email: they could hold something from the file. */
const REPORT = contactHref(`${BRAND.name} crashed`, 'What I was doing when it broke:\n\n\nMy browser and device:\n');

function CrashScreen() {
  return (
    <div role="alert" className="h-full" data-testid="crash-screen">
      <StrayPage
        tag="Incident report"
        title="Well, that wasn't supposed to vanish."
        stamp="Our fault"
        art={<TornDrawing className="w-full" />}
        action={
          <>
            <button type="button" onClick={() => window.location.reload()} className={BIG_BUTTON}>
              Start again
            </button>
            <a href={REPORT} className="text-[16px] font-semibold underline underline-offset-4">
              Tell us what happened
            </a>
          </>
        }
        note="We black out account numbers. Blacking out the whole app was not the plan."
      >
        <p>
          Something in {BRAND.name} broke. Your original file is safe on your device, exactly as you left it, and nothing was sent
          anywhere.
        </p>
        <p>You'll need to open the file again and redo any boxes you hadn't exported. Sorry about that.</p>
        {!navigator.onLine && <p className="font-semibold text-case-ink">You seem to be offline. Get back online first, then start again.</p>}
      </StrayPage>
    </div>
  );
}
