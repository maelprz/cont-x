const { spawnSync } = require('node:child_process');
const { createHash, randomUUID } = require('node:crypto');
const { createReadStream, createWriteStream, existsSync, mkdirSync, mkdtempSync, renameSync, rmSync } = require('node:fs');
const { join, resolve } = require('node:path');
const { pipeline } = require('node:stream/promises');

const appRoot = join(__dirname, '..');
const nativeRoot = join(appRoot, 'electron', 'native');
const mingw = join(nativeRoot, 'mingw');
const asset = 'winlibs-x86_64-posix-seh-gcc-16.1.0-mingw-w64ucrt-14.0.0-r3.7z';
const url = `https://github.com/brechtsanders/winlibs_mingw/releases/download/16.1.0posix-14.0.0-ucrt-r3/${asset}`;
const checksum = '69445c900db5237656bef65b41cc28123c7203e8ae17d69a284c4c2c841220f2';

function hasCompiler(directory) {
  return existsSync(join(directory, 'bin', 'gcc.exe')) &&
    existsSync(join(directory, 'x86_64-w64-mingw32', 'lib', 'default-manifest.o'));
}

function run(executable, args) {
  const result = spawnSync(executable, args, { stdio: 'inherit', windowsHide: true });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${executable} exited with ${result.status ?? result.signal}.`);
}

async function installCompiler(archivePath) {
  if (hasCompiler(mingw)) {
    console.log('Portable MinGW compiler is already present.');
    return;
  }

  const scratch = join(appRoot, 'release');
  mkdirSync(scratch, { recursive: true });
  const staging = mkdtempSync(join(scratch, 'dev-compiler-'));
  try {
    const archive = archivePath ? resolve(archivePath) : join(staging, asset);
    if (!archivePath) {
      console.log('Downloading the portable WinLibs compiler (about 104 MB)...');
      const response = await fetch(url, { signal: AbortSignal.timeout(300_000) });
      if (!response.ok || !response.body) throw new Error(`WinLibs download failed (HTTP ${response.status}).`);
      await pipeline(response.body, createWriteStream(archive));
    }

    const hash = createHash('sha256');
    for await (const chunk of createReadStream(archive)) hash.update(chunk);
    if (hash.digest('hex') !== checksum) throw new Error('The WinLibs archive did not match the pinned SHA-256 checksum.');
    console.log('Extracting the portable compiler...');
    const tar = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');
    run(tar, ['-xf', archive, '-C', staging]);
    const extracted = join(staging, 'mingw64');
    if (!hasCompiler(extracted)) throw new Error('The archive did not contain the expected MinGW compiler and manifest.');

    if (hasCompiler(mingw)) return;
    const backup = existsSync(mingw) ? join(scratch, `mingw-backup-${randomUUID()}`) : undefined;
    if (backup) renameSync(mingw, backup);
    try {
      renameSync(extracted, mingw);
    } catch (error) {
      if (backup && !existsSync(mingw)) renameSync(backup, mingw);
      throw error;
    }
    if (backup) console.log(`Saved the incomplete compiler folder at ${backup}`);
    console.log('Portable MinGW compiler is ready.');
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

async function main() {
  if (process.platform !== 'win32' || process.arch !== 'x64') {
    throw new Error('The student desktop development runtime requires Windows x64.');
  }
  await installCompiler(process.argv[2]);

  const hook = join(nativeRoot, 'keyboard-hook', 'build', 'Release', 'keyboard_hook.node');
  if (!existsSync(hook)) run(process.execPath, [join(__dirname, 'build-native.cjs')]);
  console.log('Student desktop development prerequisites are ready.');
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
