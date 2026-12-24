import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/** The gate in front of the live site, run against a throwaway git repository. */
describe('wait-for-tests', () => {
  let repo: string;
  let older: string;
  let newest: string;
  const git = (...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: repo, encoding: 'utf8' }).trim();

  beforeAll(() => {
    repo = mkdtempSync(join(tmpdir(), 'redacty-gate-'));
    git('init', '-q', '-b', 'main');
    git('commit', '-q', '--allow-empty', '-m', 'one');
    older = git('rev-parse', 'HEAD');
    git('commit', '-q', '--allow-empty', '-m', 'two');
    newest = git('rev-parse', 'HEAD');
  });
  afterAll(() => rmSync(repo, { recursive: true, force: true }));

  function run(commit: string, env: Record<string, string> = {}) {
    const r = spawnSync(process.execPath, ['scripts/wait-for-tests.mjs'], {
      encoding: 'utf8',
      env: { ...process.env, WORKERS_CI: '1', WORKERS_CI_BRANCH: 'main', WORKERS_CI_COMMIT_SHA: commit, TESTS_REPO: repo, TESTS_LIMIT_MS: '300', TESTS_EVERY_MS: '100', ...env },
    });
    return { code: r.status, text: r.stdout + r.stderr };
  }

  it('stops when the tests never finish, or GitHub cannot be reached', () => {
    expect(run(newest)).toMatchObject({ code: 1, text: expect.stringContaining('did not finish in time') });
    expect(run(newest, { TESTS_REPO: join(repo, 'missing') }).code).toBe(1);
  });

  it('stops when the tests failed, and goes ahead once a re-run passes', () => {
    git('update-ref', 'refs/ci/failed', newest);
    expect(run(newest)).toMatchObject({ code: 1, text: expect.stringContaining('the tests failed') });
    git('update-ref', 'refs/ci/passed', newest);
    expect(run(newest).code).toBe(0);
  });

  it('does not let one commit pass on the strength of another', () => {
    expect(run(older)).toMatchObject({ code: 1, text: expect.stringContaining('newer commit') });
  });

  it('stays out of the way everywhere else', () => {
    expect(run(older, { WORKERS_CI: '' }).code).toBe(0);
    expect(run(older, { WORKERS_CI_BRANCH: 'some-idea' }).code).toBe(0);
  });
});
