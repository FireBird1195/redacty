import { describeLoadError } from '../../pdf/loadErrors';
import type { LoadErrorKind } from '../../types/pdf';

export function ErrorMessage({ kind, fileName }: { kind: LoadErrorKind; fileName: string }) {
  const { title, detail } = describeLoadError(kind);
  return (
    <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4">
      <p className="font-medium text-red-900">{title}</p>
      <p className="mt-1 text-sm text-red-800">{detail}</p>
      <p className="mt-2 truncate text-xs text-red-700/80">{fileName}</p>
    </div>
  );
}
