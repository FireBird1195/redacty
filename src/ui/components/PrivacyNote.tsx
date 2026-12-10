/**
 * Short, honest privacy explanation. The full version is PrivacyPage, opened
 * from the badge in the header. Wording rule: state what the architecture
 * does, never "100% secure".
 */
export function PrivacyNote() {
  return (
    <details className="rounded-xl bg-navy/60 px-4 py-3 text-sm text-muted ring-1 ring-line">
      <summary className="cursor-pointer font-medium text-ink">How do we know your file stays private?</summary>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        <li>Your PDF is opened and processed by code running in this browser tab.</li>
        <li>There is no server that receives files. The page's security policy blocks it from sending data anywhere else.</li>
        <li>
          You can check: open your browser's developer tools, go to the Network tab, and watch while you work. Your file
          never appears in any request.
        </li>
      </ul>
    </details>
  );
}
