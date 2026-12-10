import { BRAND } from '../../brand';
import { Wordmark } from '../brand/Wordmark';
import { link } from '../kit';

interface Props {
  onHome?: () => void;
  onPrivacy: () => void;
}

/** Top of the start screens. The editor has its own top bar. */
export function Header({ onHome, onPrivacy }: Props) {
  return (
    <header className="flex items-center justify-between border-b border-rule px-5 py-3 sm:px-8">
      {onHome ? (
        <button type="button" onClick={onHome} aria-label={`${BRAND.name}, start over`}>
          <Wordmark />
        </button>
      ) : (
        <Wordmark />
      )}
      <nav aria-label="About" className="flex items-center gap-5 text-sm">
        <button type="button" onClick={onPrivacy} className={link}>
          How privacy works
        </button>
        <a href={BRAND.repoUrl} target="_blank" rel="noopener noreferrer" className={`${link} hidden sm:inline`}>
          Source code
        </a>
      </nav>
    </header>
  );
}
