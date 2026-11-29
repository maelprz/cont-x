import { Sandbox } from '@vercel/sandbox';
import type { ValidateTestCaseResponse } from './validateTestCase.js';

const directory = '/vercel/sandbox';

export async function validateInSandbox(
  source: string, input: string, expectedOutput: string, timeLimitMs: number,
): Promise<ValidateTestCaseResponse> {
  const snapshotId = process.env.COMPILER_SANDBOX_SNAPSHOT_ID;
  const sandbox = await Sandbox.create({
    timeout: 120_000,
    ...(snapshotId
      ? { source: { type: 'snapshot', snapshotId }, networkPolicy: 'deny-all' }
      : { runtime: 'node24' }),
  });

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

    await sandbox.writeFiles([
      { path: `${directory}/submission.c`, content: Buffer.from(source) },
      { path: `${directory}/input.txt`, content: Buffer.from(input) },
    ]);

    const compile = await sandbox.runCommand({
      cwd: directory,
      cmd: 'bash',
      args: ['-c', 'ulimit -f 2048; timeout --kill-after=1s 10s gcc -std=c11 -Wall -Werror submission.c -o submission 2>compile.err'],
    });
    if (compile.exitCode !== 0) {
      const diagnostics = await sandbox.runCommand({ cwd: directory, cmd: 'head', args: ['-c', '65536', 'compile.err'] });
      return {
        passed: false, actualOutput: '', runtimeError: null, timedOut: false,
        compileError: (await diagnostics.stdout()) || 'Compilation failed or exceeded its limits.',
      };
    }

    const execution = await sandbox.runCommand({
      cwd: directory,
      cmd: 'bash',
      args: ['-c', `ulimit -f 64; timeout --signal=KILL "$1" ./submission <input.txt >run.out 2>run.err
result=$?
head -c 65536 run.out
head -c 65536 run.err >&2
exit "$result"`, 'validate', `${timeLimitMs / 1000}s`],
    });
    const [actualOutput, stderr] = await Promise.all([execution.stdout(), execution.stderr()]);
    return {
      passed: execution.exitCode === 0 && actualOutput.trim() === expectedOutput.trim(),
      actualOutput,
      compileError: null,
      runtimeError: stderr || null,
      timedOut: execution.exitCode === 137,
    };
  } finally {
    await sandbox.stop().catch((error: unknown) => console.error('Compiler sandbox cleanup failed:', error));
  }
}
