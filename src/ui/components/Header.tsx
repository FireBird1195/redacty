import { BRAND } from '../../brand';
import { Mascot } from '../brand/Mascot';

interface Props {
  onHome?: () => void;
  onPrivacy: () => void;
}

export function Header({ onHome, onPrivacy }: Props) {
  const logo = (
    <span className="flex items-center gap-2.5">
      <Mascot size={28} />
      <span className="font-pixel text-[13px] tracking-tight text-byte">{BRAND.logoText}</span>
    </span>
  );
  return (
    <header className="flex items-center justify-between border-b border-line bg-void px-4 py-2.5">
      {onHome ? (
        <button type="button" onClick={onHome} aria-label={`${BRAND.name}, start over`} className="rounded">
          {logo}
        </button>
      ) : (
        logo
      )}
      <button
        type="button"
        onClick={onPrivacy}
        aria-label="How privacy works"
        className="flex items-center gap-1.5 rounded-full bg-cyan/10 px-3 py-1 text-xs font-medium text-cyan ring-1 ring-cyan/30 hover:bg-cyan/20"
      >
        <svg aria-hidden viewBox="0 0 16 16" className="size-3.5 fill-current">
          <path d="M8 1 2.5 3v4.5C2.5 11 5 13.7 8 15c3-1.3 5.5-4 5.5-7.5V3L8 1Zm-1 10L4.5 8.5l1-1L7 9l3.5-3.5 1 1L7 11Z" />
        </svg>
        <span className="hidden sm:inline">Processed in your browser</span>
        <span className="sm:hidden">On your device</span>
      </button>
    </header>
  );
}
