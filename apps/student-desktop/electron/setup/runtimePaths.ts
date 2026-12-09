import { join } from 'node:path';

// Resolve resources differently during development and after installation.
export function getRuntimePaths(
  isPackaged: boolean,
  resourcesPath: string,
  appRoot: string,
) {
  const mingw = isPackaged
    ? join(resourcesPath, 'mingw')
    : join(appRoot, 'electron', 'native', 'mingw');

  return {
    gcc: join(mingw, 'bin', 'gcc.exe'),
    gccManifest: join(mingw, 'x86_64-w64-mingw32', 'lib', 'default-manifest.o'),
    keyboardHook: isPackaged
      ? join(resourcesPath, 'native', 'keyboard_hook.node')
      : join(
          appRoot,
          'electron',
          'native',
          'keyboard-hook',
          'build',
          'Release',
          'keyboard_hook.node',
        ),
  };
}
