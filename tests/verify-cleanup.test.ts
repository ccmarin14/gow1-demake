import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';

// The browser checks must leave nothing in the temporary folder, however they end. Chrome and Node are replaced by scripts that
// write files and wait, so no browser is needed.

const CHECKS: Record<string, string[]> = {
  'browser-check.sh': [],
  'hud-shot.sh': ['pixel', 'shot.png'],
  'block-play.sh': ['shots', 'win'],
  'grab_rec.sh': ['verify-cleanup-test', 'l'],
};
const alive = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch { return false; } };
const until = async (done: () => boolean, ms: number): Promise<boolean> => {
  for (const end = Date.now() + ms; Date.now() < end;) { if (done()) return true; await new Promise((r) => setTimeout(r, 50)); }
  return done();
};

type End = 'passes' | 'fails' | 'SIGINT' | 'SIGTERM' | 'SIGHUP' | 'SIGKILL';

async function run(check: string, args: string[], end: End): Promise<{ left: string[]; living: number[]; code: number | null; hung: boolean }> {
  const box = mkdtempSync(join(tmpdir(), 'vc-'));
  const [bin, temp, log] = [join(box, 'bin'), join(box, 'tmp'), join(box, 'pids')];
  try {
    mkdirSync(bin); mkdirSync(temp); writeFileSync(log, '');
    const program = (name: string, body: string): void => { writeFileSync(join(bin, name), `#!/bin/bash\n${body}\n`); chmodSync(join(bin, name), 0o755); };
    program('google-chrome', `echo $$ >>'${log}'\nfor a in "$@"; do case $a in --user-data-dir=*) p=\${a#*=};; esac; done\nmkdir -p "$p"; mkdir "\${TMPDIR:-/tmp}/com.google.Chrome.fake"\nwhile :; do echo x >>"$p/data"; sleep 0.05; done`);
    program('node', `echo $$ >>'${log}'\ncase $1 in *vite.js) while :; do sleep 0.1; done;; esac\necho ready >>'${log}.ready'\n${end === 'passes' ? 'exit 0' : end === 'fails' ? 'exit 3' : 'while :; do sleep 0.1; done'}`);
    const child = spawn('bash', [`scripts/verify/${check}`, ...args], { env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, TMPDIR: temp, VERIFY_WAIT: '0.3' }, stdio: 'ignore' });
    const closed = new Promise<number | null>((resolve) => child.on('exit', resolve));
    if (end.startsWith('SIG')) {
      assert.ok(await until(() => existsSync(`${log}.ready`), 15000), 'the check never started');
      child.kill(end as NodeJS.Signals);
    }
    const code = await Promise.race([closed, new Promise<null>((r) => setTimeout(r, 12000, null).unref())]);
    const hung = child.exitCode === null && child.signalCode === null;
    if (hung) child.kill('SIGKILL');
    const pids = (): number[] => readFileSync(log, 'utf8').trim().split('\n').map(Number);
    await until(() => readdirSync(temp).length === 0 && !pids().some(alive), end === 'SIGKILL' ? 8000 : 500);
    const living = pids().filter(alive);
    const left = readdirSync(temp);
    for (const pid of living) process.kill(pid, 'SIGKILL');
    return { left, living, code, hung };
  } finally {
    rmSync(box, { recursive: true, force: true, maxRetries: 5 });
  }
}

describe('the browser checks clean up after themselves', { concurrency: 6 }, () => {
  for (const [check, args] of Object.entries(CHECKS)) {
    for (const end of ['passes', 'fails', 'SIGINT', 'SIGTERM', 'SIGHUP', 'SIGKILL'] as const) {
      test(`${check} leaves no folder and no process: ${end}`, async () => {
        const { left, living, code, hung } = await run(check, args, end);
        assert.equal(hung, false, 'the check did not stop');
        assert.deepEqual(left, [], 'folders left behind');
        assert.deepEqual(living, [], 'processes left behind');
        if (end === 'passes') assert.equal(code, 0);
        if (end === 'fails') assert.equal(code, 3, 'the failure of the check must be told');
      });
    }
  }
});
