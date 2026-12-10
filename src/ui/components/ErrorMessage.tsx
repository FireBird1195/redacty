import { describeLoadError } from '../../pdf/loadErrors';
import type { LoadErrorKind } from '../../types/pdf';
import { Mascot } from '../brand/Mascot';
import { notice } from '../kit';

export function ErrorMessage({ kind, fileName }: { kind: LoadErrorKind; fileName: string }) {
  const { title, detail } = describeLoadError(kind);
  return (
    <div role="alert" className={`${notice.danger} flex items-start gap-3 p-4`}>
      <Mascot state="error" size={40} className="shrink-0" />
      <div className="min-w-0">
        <p className="font-semibold">{title}</p>
        <p className="mt-1 text-muted">{detail}</p>
        <p className="mt-2 truncate font-mono text-xs text-faint">{fileName}</p>
      </div>
    </div>
  );
}
