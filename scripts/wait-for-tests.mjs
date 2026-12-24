// Runs before every build, but only does something in Cloudflare's build of
// the main branch: it waits until GitHub's tests have passed for this exact
// commit. If they fail, or never finish, the build stops and the live site
// stays on the last good version.
//
// How it knows: when the tests finish on main, CI (.github/workflows/ci.yml)
// points refs/ci/passed or refs/ci/failed at the commit. Reading those needs
// no password, because the repository is public.
import { execFileSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const REPO = process.env.TESTS_REPO ?? 'https://github.com/firebird1195/redacty.git';
// The tests take about 7 minutes. Cloudflare ends a build after 20.
const LIMIT_MS = Number(process.env.TESTS_LIMIT_MS ?? 15 * 60_000);
const EVERY_MS = Number(process.env.TESTS_EVERY_MS ?? 15_000);

if (process.env.WORKERS_CI !== '1' || process.env.WORKERS_CI_BRANCH !== 'main') process.exit(0);

function stop(why) {
  console.error(`Not deploying: ${why}`);
  process.exit(1);
}

const commit = process.env.WORKERS_CI_COMMIT_SHA;
if (!commit) stop('Cloudflare did not say which commit this is.');

function readRefs() {
  try {
    const out = execFileSync('git', ['ls-remote', REPO, 'refs/heads/main', 'refs/ci/passed', 'refs/ci/failed'], { encoding: 'utf8', timeout: 30_000 });
    return Object.fromEntries(out.trim().split('\n').filter(Boolean).map((line) => line.split('\t').reverse()));
  } catch (err) {
    console.warn(`Could not reach GitHub, trying again: ${err.message}`);
    return {};
  }
}

console.log(`Waiting for the tests on ${commit.slice(0, 7)}`);
const deadline = Date.now() + LIMIT_MS;
for (;;) {
  const refs = readRefs();
  if (refs['refs/ci/passed'] === commit) break;
  if (refs['refs/ci/failed'] === commit) stop('the tests failed. Fix them and push again.');
  if (refs['refs/heads/main'] && refs['refs/heads/main'] !== commit) stop('main has a newer commit, which gets its own build.');
  if (Date.now() + EVERY_MS > deadline) stop('the tests did not finish in time. Once they pass, press "Retry build" in Cloudflare.');
  await sleep(EVERY_MS);
}
console.log('Tests passed, building');
