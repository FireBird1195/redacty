import { saveBlob, type Outcome } from '../../batch/downloads';
import type { BatchFile } from '../../batch/types';
import { Icon } from '../Icon';
import { btn, notice } from '../kit';

interface Props {
  outcome: Outcome & { cancelled: boolean; toFolder: boolean; locked: boolean };
  fileOf: (id: string) => BatchFile | undefined;
  onClose: () => void;
  onMore: () => void;
  onSaveLayout?: () => void;
}

/** What happened, after several files were made. */
export function AllSaved({ outcome: { saved, failed, zips, again, cancelled, toFolder, locked }, fileOf, onClose, onMore, onSaveLayout }: Props) {
  const none = saved.length === 0;
  const where = toFolder
    ? 'Saved in the folder you picked.'
    : zips > 1
      ? `Saved to your downloads in ${zips} zip files, to go easy on your device's memory.`
      : zips === 1
        ? 'Saved to your downloads as redacted-files.zip.'
        : 'Saved to your downloads.';
  const layout = !none && onSaveLayout;
  return (
    <div className="px-6 pb-6">
      <p className="text-ink-2" data-testid="export-result">
        {none
          ? cancelled
            ? 'You stopped it. Your boxes are unchanged.'
            : 'Your boxes are unchanged, so you can try again.'
          : `${where} Each one passed every check.${locked ? ' The PDFs open only with your password, so send it separately.' : ''}${cancelled ? ' You stopped before the rest.' : ''}`}
      </p>
      {failed.length > 0 && (
        <div role="alert" className={`${notice.error} mt-4`}>
          <p className="font-semibold">
            {failed.length} {failed.length === 1 ? 'file' : 'files'} couldn't be made
          </p>
          <ul className="mt-1 space-y-1">
            {failed.map((x) => (
              <li key={x.id}>
                <span className="font-mono text-[13px]">
                  {fileOf(x.id)?.number}. {fileOf(x.id)?.name}
                </span>
                : {x.why}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="mt-6 flex flex-col gap-2">
        {layout && (
          <button type="button" onClick={onSaveLayout} className={btn.gold}>
            <Icon name="layouts" className="size-[18px]" />
            Save this layout for next time
          </button>
        )}
        <button type="button" onClick={onMore} className={layout ? btn.secondary : btn.primary}>
          Open more files
        </button>
        <div className="flex justify-between gap-2">
          <button type="button" onClick={onClose} className={btn.quiet}>
            Back to editing
          </button>
          {again.length > 0 && (
            <button type="button" onClick={() => again.forEach((x, i) => window.setTimeout(() => saveBlob(x.blob, x.name), i * 250))} className={btn.quiet}>
              Download again
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
