import { useState } from 'react';
import { describeLoadError } from '../../pdf/loadErrors';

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
      className="rounded-2xl border border-stone-200 bg-white p-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (password) onSubmit(password);
      }}
    >
      <h2 className="font-semibold">{msg.title}</h2>
      <p className="mt-1 text-sm text-stone-600">{msg.detail}</p>
      <p className="mt-1 truncate text-xs text-stone-500">{fileName}</p>
      <label className="mt-4 block text-sm font-medium" htmlFor="pdf-password">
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
        className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 focus:border-stone-900 focus:outline-none"
      />
      <div className="mt-4 flex gap-2">
        <button type="submit" className="rounded-lg bg-stone-900 px-4 py-2 font-medium text-white hover:bg-stone-700">
          Open
        </button>
        <button type="button" onClick={onCancel} className="rounded-lg px-4 py-2 text-stone-700 hover:bg-stone-100">
          Cancel
        </button>
      </div>
    </form>
  );
}
