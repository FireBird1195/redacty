import { useState } from 'react';
import { describeLoadError } from '../../pdf/loadErrors';
import { btn, card } from '../kit';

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
      className={`${card} p-6`}
      onSubmit={(e) => {
        e.preventDefault();
        if (password) onSubmit(password);
      }}
    >
      <h2 className={['text-lg font-semibold', incorrect ? 'text-danger' : ''].join(' ')}>{msg.title}</h2>
      <p className="mt-1 text-sm text-muted">{msg.detail}</p>
      <p className="mt-1 truncate font-mono text-xs text-faint">{fileName}</p>
      <label className="mt-5 block text-sm font-medium" htmlFor="pdf-password">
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
        className="mt-1 w-full rounded-lg bg-void px-3 py-2 text-ink ring-1 ring-line focus:ring-2 focus:ring-cyan focus:outline-none aria-[invalid=true]:ring-danger"
      />
      <div className="mt-5 flex gap-2">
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
