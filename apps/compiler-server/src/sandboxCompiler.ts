import { Sandbox } from '@vercel/sandbox';
import { waitUntil } from '@vercel/functions';
import type { ValidateTestCaseResponse } from './validateTestCase.js';

const directory = '/vercel/sandbox';
const runTestCase = `
if ! (ulimit -f 2048; timeout --kill-after=1s 10s gcc -std=c11 -Wall -Werror submission.c -o submission) 2>compile.err; then
  head -c 65536 compile.err >&2
  exit 2
fi

(ulimit -f 64; timeout --signal=KILL "$1" ./submission) <input.txt >run.out 2>run.err
result=$?
head -c 65536 run.out
head -c 65536 run.err >&2
case "$result" in
  0) exit 0 ;;
  137) exit 3 ;;
  *) exit 1 ;;
esac`;

export async function validateInSandbox(
  source: string, input: string, expectedOutput: string, timeLimitMs: number,
): Promise<ValidateTestCaseResponse> {
  const snapshotId = process.env.COMPILER_SANDBOX_SNAPSHOT_ID;
  const started = performance.now();
  const sandbox = await Sandbox.create({
    timeout: 120_000,
    persistent: false,
    ...(snapshotId
      ? { source: { type: 'snapshot', snapshotId }, networkPolicy: 'deny-all' }
      : { runtime: 'node24' }),
  });
  const created = performance.now();
  let setupFinished = created;

  try {
    if (!snapshotId) {
      // Keep a missing GCC executable inside the shell so the install can run.
      const gcc = await sandbox.runCommand('bash', ['-c', 'command -v gcc']);
      if (gcc.exitCode !== 0) {
        const install = await sandbox.runCommand({
          cmd: 'timeout', args: ['--kill-after=2s', '60s', 'dnf', 'install', '-y', 'gcc'], sudo: true,
        });
        if (install.exitCode !== 0) {
          const diagnostics = (await install.stderr()).slice(-2000);
          throw new Error(`Sandbox GCC install exited with code ${install.exitCode}: ${diagnostics}`);
        }
      }
      await sandbox.update({ networkPolicy: 'deny-all' });
    }
    setupFinished = performance.now();

    await sandbox.writeFiles([
      { path: `${directory}/submission.c`, content: Buffer.from(source) },
      { path: `${directory}/input.txt`, content: Buffer.from(input) },
    ]);

    const execution = await sandbox.runCommand({
      cwd: directory,
      cmd: 'bash',
      args: ['-c', runTestCase, 'validate', `${timeLimitMs / 1000}s`],
    });
    const [actualOutput, stderr] = await Promise.all([execution.stdout(), execution.stderr()]);
    const compileFailed = execution.exitCode === 2;
    return {
      passed: execution.exitCode === 0 && actualOutput.trim() === expectedOutput.trim(),
      actualOutput,
      compileError: compileFailed ? stderr || 'Compilation failed or exceeded its limits.' : null,
      runtimeError: compileFailed ? null : stderr || null,
      timedOut: execution.exitCode === 3,
    };
  } finally {
    const finished = performance.now();
    const cleanup = sandbox.stop().catch((error: unknown) => {
      console.error('Compiler sandbox cleanup failed:', error);
    }).then(() => {
      console.info('Compiler sandbox timings', {
        snapshot: Boolean(snapshotId),
        createMs: Math.round(created - started),
        setupMs: Math.round(setupFinished - created),
        validationMs: Math.round(finished - setupFinished),
        cleanupMs: Math.round(performance.now() - finished),
      });
    });
    if (process.env.VERCEL === '1' && process.env.VERCEL_ENV !== 'development') {
      waitUntil(cleanup);
    } else {
      await cleanup;
    }
  }
}
