// Builds docs/review/REVIEW-PACK.md (git-ignored): the review brief, the review log, the architecture
// notes, the source files that carry the security and product claims, and a
// list of every test by name, in one plain-text file. For reviewers (people
// or AI models) that can't open the files inside a zip.
//   node scripts/make-review-pack.mjs
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const DOCS = ['docs/review/REVIEW-BRIEF.md', 'docs/review/REVIEW-LOG.md', 'docs/architecture.md', 'docs/deploy.md'];
const SOURCE = [
  'package.json',
  '.github/workflows/ci.yml',
  'vite.config.ts',
  'src/main.tsx',
  'src/pdf/load.ts',
  'src/state/useDocument.ts',
  'src/state/rememberBoxes.ts',
  'src/state/useBarcodeScan.ts',
  'src/detect/normalize.ts',
  'src/detect/match.ts',
  'src/detect/rules.ts',
  'src/detect/validators.ts',
  'src/detect/ocrScan.ts',
  'src/detect/barcodes.ts',
  'src/ocr/ocr.ts',
  'src/export/exportPipeline.ts',
  'src/export/burn.ts',
  'src/export/build.ts',
  'src/export/verify.ts',
  'src/export/outputName.ts',
  'src/geometry/coords.ts',
  'src/ui/components/Viewer.tsx',
  'src/ui/components/SuggestionsPanel.tsx',
  'src/ui/components/ExportDialog.tsx',
  'src/ui/components/OutputPreview.tsx',
  'src/ui/components/ShareBar.tsx',
  'src/ui/components/PrivacyPage.tsx',
  'src/ui/useFocusTrap.ts',
  'src/lib/leaveGuard.ts',
  'src/lib/newId.ts',
];
/** Tests added or changed in review rounds, shown in full rather than by name only. */
const TESTS_IN_FULL = [
  'tests/unit/round2Rules.test.ts',
  'tests/unit/verifyFixtures.test.ts',
  'tests/unit/barcodeScan.test.ts',
  'tests/e2e/review-fixes.spec.ts',
  'tests/e2e/privacy.spec.ts',
  'tests/e2e/a11y.spec.ts',
  'tests/e2e/a11y-scan.ts',
];
/** The runners' own output, saved by: npx vitest run --reporter=verbose > docs/review/test-output/unit.txt, and npx playwright test --reporter=list > docs/review/test-output/e2e.txt */
const RUNNER_OUTPUT = ['docs/review/test-output/unit.txt', 'docs/review/test-output/e2e.txt'];

const fence = (file) => (file.endsWith('.tsx') ? 'tsx' : file.endsWith('.ts') ? 'ts' : file.endsWith('.json') ? 'json' : file.endsWith('.yml') ? 'yaml' : '');
const parts = [
  '# Redacty review pack',
  '',
  'Everything a reviewer needs in one file: the brief, what happened in earlier review rounds, the architecture, the',
  'source behind each claim, and every test by name. All personal-looking data in this project is invented.',
  '',
];
for (const f of DOCS) parts.push(`---\n\n<!-- ${f} -->\n\n${readFileSync(f, 'utf8')}`);

parts.push('---\n\n# Source\n');
for (const f of SOURCE) parts.push(`## \`${f}\`\n\n\`\`\`${fence(f)}\n${readFileSync(f, 'utf8').trimEnd()}\n\`\`\`\n`);

parts.push('---\n\n# Tests added in review rounds, in full\n');
for (const f of TESTS_IN_FULL) parts.push(`## \`${f}\`\n\n\`\`\`ts\n${readFileSync(f, 'utf8').trimEnd()}\n\`\`\`\n`);

parts.push('---\n\n# Every test, by name\n\nTests generated in a loop appear once here; the runner output below lists every case.\n');
for (const dir of ['tests/unit', 'tests/e2e']) {
  for (const f of readdirSync(dir).filter((n) => /\.(spec|test)\.ts$/.test(n)).sort()) {
    const text = readFileSync(`${dir}/${f}`, 'utf8');
    const names = [...text.matchAll(/^\s*(?:it|test)\(\s*(['"`])(.+?)\1/gm)].map((m) => `- ${m[2]}`);
    parts.push(`## \`${dir}/${f}\` (${names.length})\n\n${names.join('\n')}\n`);
  }
}

const ESC = String.fromCharCode(27);
const strip = (t) => t.split(ESC).map((s, i) => (i === 0 ? s : s.replace(/^\[[0-9;]*m/, ""))).join("");
parts.push('---\n\n# Runner output, unedited (colour codes removed)\n');
for (const f of RUNNER_OUTPUT) parts.push(`## \`${f}\`\n\n\`\`\`\n${strip(readFileSync(f, 'utf8')).trimEnd()}\n\`\`\`\n`);

writeFileSync('docs/review/REVIEW-PACK.md', parts.join('\n'));
console.log(`wrote docs/review/REVIEW-PACK.md (${Math.round(Buffer.byteLength(parts.join('\n')) / 1024)} KB)`);
