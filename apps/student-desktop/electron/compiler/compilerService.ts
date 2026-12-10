import { app } from 'electron';
import { execFile, spawn, type ExecFileException } from 'child_process';
import { copyFileSync, existsSync, writeFileSync, mkdtempSync, rmSync } from 'fs';
import { basename, join, dirname, delimiter, toNamespacedPath } from 'path';
import { tmpdir } from 'os';
import { getRuntimePaths } from '../setup/runtimePaths';
import { recordNativeEvent } from '../technicalLogs';
import { withWindowsCompilerPath } from './windowsCompilerPath';

export interface CompileResult {
  success: boolean;
  binaryPath?: string;
  stderr: string;
}

export interface RunResult {
  stdout: string;
  stderr: string;
  timedOut: boolean;
  exitCode: number | null;
  runtimeError?: string;
  executionTimeMs: number;
}

const COMPILE_TIMEOUT_MS = 15_000;
const DEFAULT_TEST_TIMEOUT_MS = 5_000;
const MAX_TEST_TIMEOUT_MS = 30_000; // Matches the teacher's test-case editor.
const MAX_OUTPUT_BYTES = 1024 * 1024;

const TOOLCHAIN_ENV_OVERRIDES = new Set([
  'PATH', 'TEMP', 'TMP', 'TMPDIR', 'GCC_EXEC_PREFIX', 'COMPILER_PATH', 'LIBRARY_PATH',
  'CPATH', 'C_INCLUDE_PATH', 'CPLUS_INCLUDE_PATH', 'OBJC_INCLUDE_PATH',
]);

// Keep the bundled compiler isolated from external toolchains on the machine.
function compilerEnvironment() {
  const { gcc, gccManifest } = getRuntimePaths(
    app.isPackaged,
    process.resourcesPath,
    process.env.APP_ROOT ?? app.getAppPath(),
  );
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    const name = key.toUpperCase();
    if (TOOLCHAIN_ENV_OVERRIDES.has(name) || name.startsWith('CONTX_MYSQL_')) delete env[key];
  }
  const windowsDir = process.env.SystemRoot ?? process.env.WINDIR;
  const systemPaths = windowsDir ? [join(windowsDir, 'System32'), windowsDir] : [];
  return {
    gcc,
    gccManifest,
    env,
    systemPaths,
  };
}

// Compile in a unique temporary directory without copying MinGW.
export async function compileSource(sourceCode: string): Promise<CompileResult> {
  const started = Date.now();
  const tempRoot = tmpdir();
  const workName = basename(mkdtempSync(toNamespacedPath(join(tempRoot, 'contx-submission-'))));
  const workDir = join(tempRoot, workName);
  const sourcePath = join(workDir, 'submission.c');
  const binaryPath = join(workDir, 'submission.exe');

  try {
    writeFileSync(sourcePath, sourceCode, 'utf-8');

    const { gcc, gccManifest, env, systemPaths } = compilerEnvironment();
    if (!existsSync(gcc) || !existsSync(gccManifest)) {
      throw new Error('The bundled C compiler is incomplete. Reinstall Contx Desktop.');
    }

    // MinGW's default manifest spec splits an absolute path at spaces.
    // Link that same manifest as an explicit relative input. -B./ prevents
    // MinGW's absolute-path manifest spec from adding a second copy.
    copyFileSync(gccManifest, join(workDir, 'default-manifest.o'));
    const proc = await withWindowsCompilerPath(dirname(dirname(gcc)), compilerRoot =>
      withWindowsCompilerPath(workDir, cwd => {
        const bin = join(compilerRoot, 'bin');
        return new Promise<{ error: ExecFileException | null; stderr: string }>(resolve => execFile(
          join(bin, 'gcc.exe'),
          [
            '-B./',
            '-no-canonical-prefixes',
            '-std=c11',
            '-Wall',
            '-Werror',
            'submission.c',
            'default-manifest.o',
            '-o',
            'submission.exe',
          ],
          {
            cwd,
            env: { ...env, PATH: [bin, ...systemPaths].join(delimiter), TMPDIR: cwd, TEMP: cwd, TMP: cwd },
            encoding: 'utf-8',
            windowsHide: true,
            timeout: COMPILE_TIMEOUT_MS,
            maxBuffer: MAX_OUTPUT_BYTES,
          },
          (error, _stdout, stderr) => resolve({ error, stderr }),
        ));
      }),
    );

    if (proc.error) {
      const issue = proc.error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' ? 'compile_output_limit'
        : proc.error.killed ? 'compile_timeout' : 'compile_error';
      const diagnostics = proc.stderr || proc.error.message;
      if (issue === 'compile_error' && (typeof proc.error.code !== 'number' ||
          /gcc(?:\.exe)?: fatal error: cannot execute/i.test(diagnostics))) {
        throw new Error(`The local C compiler could not run. ${diagnostics}`.trim());
      }

      cleanupDir(workDir);
      recordNativeEvent({ kind: 'compiler', operation: 'compile_source', outcome: 'failure',
        detail_code: issue,
        duration_ms: Date.now() - started });
      return {
        success: false,
        stderr: issue === 'compile_timeout' ? 'Compilation exceeded the 15-second limit.'
          : issue === 'compile_output_limit' ? 'Compiler output exceeded the 1 MiB limit.' : diagnostics,
      };
    }

    // The caller cleans this directory after running its test cases.
    recordNativeEvent({ kind: 'compiler', operation: 'compile_source', outcome: 'success', duration_ms: Date.now() - started });
    return {
      success: true,
      binaryPath,
      stderr: proc.stderr ?? '',
    };
  } catch (error) {
    cleanupDir(workDir);
    recordNativeEvent({ kind: 'compiler', operation: 'compile_source', outcome: 'failure', detail_code: 'compiler_unavailable', duration_ms: Date.now() - started });
    throw error;
  }
}

// Execute a compiled program with bounded output and a time limit.
export function runBinary(
  binaryPath: string,
  stdinInput: string,
  timeoutMs: number,
): Promise<RunResult> {
  const { gcc, env, systemPaths } = compilerEnvironment();
  return withWindowsCompilerPath(dirname(dirname(gcc)), compilerRoot =>
    withWindowsCompilerPath(dirname(binaryPath), cwd =>
      runProgram(join(cwd, basename(binaryPath)), cwd, stdinInput, timeoutMs, {
        ...env,
        PATH: [join(compilerRoot, 'bin'), ...systemPaths].join(delimiter),
        TEMP: cwd,
        TMP: cwd,
        TMPDIR: cwd,
      }),
    ),
  );
}

function runProgram(
  binaryPath: string,
  cwd: string,
  stdinInput: string,
  timeoutMs: number,
  env: NodeJS.ProcessEnv,
): Promise<RunResult> {
  const started = performance.now();
  return new Promise((resolve) => {
    const child = spawn(binaryPath, [], {
      cwd,
      env,
      windowsHide: true,
    });

    let stdout = '';
    let stderr = '';
    let outputBytes = 0;
    let stoppedBy: 'runtime_timeout' | 'output_limit' | undefined;
    let finished = false;

    const executionLimit = Number.isFinite(timeoutMs) && timeoutMs > 0
      ? Math.min(Math.ceil(timeoutMs), MAX_TEST_TIMEOUT_MS)
      : DEFAULT_TEST_TIMEOUT_MS;

    const timer = setTimeout(() => {
      if (!stoppedBy) {
        stoppedBy = 'runtime_timeout';
        child.kill();
      }
    }, executionLimit);

    const finish = (exitCode: number | null, launchFailed = false) => {
      if (finished) return;

      finished = true;
      clearTimeout(timer);
      const executionTimeMs = Math.round(performance.now() - started);
      const detail = stoppedBy ?? (exitCode === 0 ? 'completed' : 'runtime_error');
      const runtimeError = stoppedBy === 'output_limit' ? 'Program output exceeded the 1 MiB limit.'
        : detail === 'runtime_error' ? describeRuntimeError(exitCode, launchFailed) : undefined;
      recordNativeEvent({ kind: 'compiler', operation: 'run_program', outcome: detail === 'completed' ? 'success' : 'failure',
        detail_code: detail, duration_ms: executionTimeMs });

      resolve({
        stdout,
        stderr,
        timedOut: stoppedBy === 'runtime_timeout',
        exitCode: stoppedBy ? null : exitCode,
        runtimeError,
        executionTimeMs,
      });
    };

    const collectOutput = (chunk: Buffer, isError: boolean) => {
      if (stoppedBy) return;

      outputBytes += chunk.length;

      if (outputBytes > MAX_OUTPUT_BYTES) {
        stoppedBy = 'output_limit';
        child.kill();
        return;
      }

      if (isError) {
        stderr += chunk.toString();
      } else {
        stdout += chunk.toString();
      }
    };

    child.stdout.on('data', (chunk: Buffer) => {
      collectOutput(chunk, false);
    });

    child.stderr.on('data', (chunk: Buffer) => {
      collectOutput(chunk, true);
    });

    // Missing executables or DLL-related launch failures must not crash Electron.
    child.once('error', (error) => {
      stderr += `\n${error.message}`;
      finish(null, true);
    });

    // A program may exit before it finishes reading its input.
    child.stdin.on('error', (error: NodeJS.ErrnoException) => {
      if (error.code !== 'EPIPE') {
        stderr += `\n${error.message}`;
      }
    });

    child.once('close', (exitCode) => {
      finish(exitCode);
    });

    child.stdin.end(stdinInput);
  });
}

function describeRuntimeError(exitCode: number | null, launchFailed: boolean): string {
  if (launchFailed) return 'The compiled program could not start.';
  if (exitCode === null) return 'The program stopped unexpectedly.';
  if ((exitCode >>> 0) === 0xc00000fd) return 'Stack overflow. Check for recursion that goes too deep.';
  return `The program exited with status ${exitCode}.`;
}

// Remove a completed submission's temporary directory.
export function cleanupDir(workDir: string): void {
  rmSync(workDir, {
    recursive: true,
    force: true,
    maxRetries: 3,
    retryDelay: 100,
  });
}
