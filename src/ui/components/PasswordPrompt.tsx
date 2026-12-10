import { useState } from 'react';
import { describeLoadError } from '../../pdf/loadErrors';
import { btn } from '../kit';

interface Props {
  fileName: string;
  incorrect: boolean;
  onSubmit: (password: string) => void;
  onCancel: () => void;
}

export function PasswordPrompt({ fileName, incorrect, onSubmit, onCancel }: Props) {
  const [password, setPassword] = useState('');
  const msg = describeLoadError(incorrect ? 'password-incorrect' : 'password-required');
  return (
    <form
      className="max-w-md"
      onSubmit={(e) => {
        e.preventDefault();
        if (password) onSubmit(password);
      }}
    >
      <h2 className={['text-xl font-semibold', incorrect ? 'text-error' : ''].join(' ')}>{msg.title}</h2>
      <p className="mt-1 text-ink-2">{msg.detail}</p>
      <p className="mt-1 truncate text-sm text-ink-2">{fileName}</p>
      <label className="mt-6 block text-sm font-semibold" htmlFor="pdf-password">
        Password
      </label>
      <input
        id="pdf-password"
        type="password"
        autoComplete="off"
        autoFocus
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        aria-invalid={incorrect}
        className="mt-1 h-10 w-full rounded-[var(--radius-ctl)] border border-rule-strong bg-paper px-3 focus:border-link focus:outline-2 focus:outline-link aria-[invalid=true]:border-error"
      />
      <p className="mt-2 text-sm text-ink-2">The password is used only in this tab to unlock the file. It isn't stored or sent.</p>
      <div className="mt-6 flex gap-2">
        <button type="submit" className={btn.primary}>
          Open
        </button>
        <button type="button" onClick={onCancel} className={btn.secondary}>
          Cancel
        </button>
      </div>
    </form>
  );
}
