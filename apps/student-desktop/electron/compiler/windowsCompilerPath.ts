import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

// GCC and binutils append compiler-specific segments subject to legacy Windows path limits.
const MAX_DIRECT_DIRECTORY_LENGTH = 140;
const MAX_SUBST_DIRECTORY_LENGTH = 247;

export function withWindowsCompilerPath<T>(directory: string, usePath: (path: string) => T): T {
  if (/^[\x20-\x7e]+$/.test(directory) && directory.length <= MAX_DIRECT_DIRECTORY_LENGTH) {
    return usePath(directory);
  }

  if (directory.length > MAX_SUBST_DIRECTORY_LENGTH) {
    // SUBST itself has a legacy path limit. Shorten a parent first.
    let parent = dirname(directory);
    while (parent.length > MAX_SUBST_DIRECTORY_LENGTH) parent = dirname(parent);
    return withDriveAlias(parent, root => {
      const shortened = join(root, relative(parent, directory));
      if (shortened.length >= directory.length) {
        throw new Error('Contx could not shorten the Windows path for the bundled compiler.');
      }
      return withWindowsCompilerPath(shortened, usePath);
    });
  }

  return withDriveAlias(directory, usePath);
}

function withDriveAlias<T>(directory: string, usePath: (path: string) => T): T {
  const windowsDir = process.env.SystemRoot ?? process.env.WINDIR;
  if (!windowsDir) throw new Error('Could not locate Windows to prepare the bundled compiler.');
  const subst = join(windowsDir, 'System32', 'subst.exe');
  const options = { windowsHide: true, timeout: 2_000 };

  for (const letter of 'ZYXWVUTSRQPONMLKJIHGFED') {
    const drive = letter + ':';
    const root = drive + '\\';
    if (existsSync(root)) continue;
    const mount = spawnSync(subst, [drive, directory], options);
    if (mount.error) throw new Error(`Could not prepare a temporary Windows drive for the bundled compiler: ${mount.error.message}`);
    if (mount.status !== 0) continue;

    const release = () => {
      const unmount = spawnSync(subst, [drive, '/D'], options);
      if (unmount.status !== 0) console.warn(`Could not release temporary compiler drive ${drive}.`);
    };
    let pending = false;
    try {
      const result = usePath(root);
      if (result instanceof Promise) {
        pending = true;
        return result.finally(release) as T;
      }
      return result;
    } finally {
      if (!pending) release();
    }
  }

  throw new Error('Contx could not reserve a temporary drive letter for this compiler path.');
}
