import { app } from 'electron';
import { spawn, spawnSync } from 'child_process';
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
}

const COMPILE_TIMEOUT_MS = 15_000;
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
export function compileSource(sourceCode: string): CompileResult {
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
    const proc = withWindowsCompilerPath(dirname(dirname(gcc)), compilerRoot =>
      withWindowsCompilerPath(workDir, cwd => {
        const bin = join(compilerRoot, 'bin');
        return spawnSync(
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
        );
      }),
    );

    if (proc.status !== 0) {
      const diagnostics = [
        proc.error?.message,
        proc.stderr,
      ].filter(Boolean).join('\n');

      if (proc.error || proc.signal || /gcc(?:\.exe)?: fatal error: cannot execute/i.test(diagnostics)) {
        throw new Error(`The local C compiler could not run. ${diagnostics}`.trim());
      }

      cleanupDir(workDir);
      recordNativeEvent({ kind: 'compiler', operation: 'compile_source', outcome: 'failure',
        detail_code: (proc.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT' ? 'compile_timeout' : 'compile_error',
        duration_ms: Date.now() - started });
      return {
        success: false,
        stderr: diagnostics || 'Compilation failed.',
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
  const started = Date.now();
  return new Promise((resolve) => {
    const child = spawn(binaryPath, [], {
      cwd,
      env,
      windowsHide: true,
    });

    let stdout = '';
    let stderr = '';
    let outputBytes = 0;
    let timedOut = false;
    let outputLimited = false;
    let finished = false;

    // Use the supplied limit, or five seconds if it is invalid.
    const executionLimit =
      Number.isFinite(timeoutMs) &&
      timeoutMs > 0 &&
      timeoutMs <= 2_147_483_647
        ? Math.ceil(timeoutMs)
        : 5_000;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, executionLimit);

    const finish = (exitCode: number | null) => {
      if (finished) return;

      finished = true;
      clearTimeout(timer);
      const detail = timedOut ? 'runtime_timeout' : outputLimited ? 'output_limit' : exitCode === 0 ? 'completed' : 'runtime_error';
      recordNativeEvent({ kind: 'compiler', operation: 'run_program', outcome: detail === 'completed' ? 'success' : 'failure',
        detail_code: detail, duration_ms: Date.now() - started });

      resolve({
        stdout,
        stderr,
        timedOut,
        exitCode,
      });
    };

    const collectOutput = (chunk: Buffer, isError: boolean) => {
      if (outputLimited) return;

      outputBytes += chunk.length;

      if (outputBytes > MAX_OUTPUT_BYTES) {
        outputLimited = true;
        stderr += '\nProgram output exceeded the 1 MiB limit.';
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
      finish(null);
    });

    // A program may exit before it finishes reading its input.
    child.stdin.on('error', (error: NodeJS.ErrnoException) => {
      if (error.code !== 'EPIPE') {
        stderr += `\n${error.message}`;
      }
    });

    child.once('close', (exitCode) => {
      finish(outputLimited ? null : exitCode);
    });

    child.stdin.end(stdinInput);
  });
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
