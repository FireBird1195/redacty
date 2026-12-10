import { useState } from 'react';
import { forgetAll, REMEMBER_DAYS, setRememberEnabled } from '../../state/rememberBoxes';

/**
 * Opt-in switch for remembering box positions on this device. Off by default.
 * The explanation says exactly what is and isn't kept.
 */
export function RememberSetting({ enabled, onChange }: { enabled: boolean; onChange: (on: boolean) => void }) {
  const [forgotten, setForgotten] = useState(false);
  return (
    <div className="border-b border-stone-200 px-4 py-3 text-sm" data-testid="remember-setting">
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          className="mt-0.5 size-4 accent-stone-900"
          checked={enabled}
          onChange={(e) => {
            setRememberEnabled(e.target.checked);
            onChange(e.target.checked);
            setForgotten(false);
          }}
        />
        <span>
          <span className="font-medium">Remember my boxes on this device</span>
          <span className="block text-xs text-stone-500">
            Keeps only box positions for {REMEMBER_DAYS} days, so you can pick up where you left off. Never the PDF or its text.
          </span>
        </span>
      </label>
      {enabled && (
        <button
          type="button"
          className="mt-1 ml-6 text-xs text-stone-600 underline"
          onClick={() => {
            forgetAll();
            setForgotten(true);
          }}
        >
          {forgotten ? 'Saved boxes deleted' : 'Forget all saved boxes'}
        </button>
      )}
    </div>
  );
}
