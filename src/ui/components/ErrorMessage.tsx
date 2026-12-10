import { describeLoadError } from '../../pdf/loadErrors';
import type { LoadErrorKind } from '../../types/pdf';
import { notice } from '../kit';

export function ErrorMessage({ kind, fileName }: { kind: LoadErrorKind; fileName: string }) {
  const { title, detail } = describeLoadError(kind);
  return (
    <div role="alert" className={notice.error}>
      <p className="font-semibold">{title}</p>
      <p className="mt-1">{detail}</p>
      <p className="mt-2 truncate text-sm text-ink-2">{fileName}</p>
    </div>
  );
}
