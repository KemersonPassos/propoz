/* global __dirname */
const fs = require('fs');
const os = require('os');
const path = require('path');

/**
 * Em partições montadas sem bit de execução (ex: NTFS/exFAT em /mnt/HDKEM),
 * binários nativos dentro de node_modules (`hermesc` e `dotslash`) falham com EACCES.
 * Este wrapper copia esses binários para /tmp com permissão +x (0755) antes de iniciar o @expo/cli.
 */
function stageExecutable(srcPath, dstPath) {
  fs.mkdirSync(path.dirname(dstPath), { recursive: true });
  const srcStat = fs.statSync(srcPath);
  const dstStat = fs.existsSync(dstPath) ? fs.statSync(dstPath) : null;
  if (!dstStat || dstStat.size !== srcStat.size) {
    fs.copyFileSync(srcPath, dstPath);
  }
  fs.chmodSync(dstPath, 0o755);
  return dstPath;
}

if (process.platform === 'linux') {
  const tmpBase = path.join(os.tmpdir(), 'propoz-native-bin');

  // 1. Hermes Compiler (hermesc)
  if (!process.env.REACT_NATIVE_OVERRIDE_HERMES_DIR) {
    const srcHermes = path.join(
      __dirname,
      '..',
      'node_modules',
      'hermes-compiler',
      'hermesc',
      'linux64-bin',
      'hermesc'
    );
    if (fs.existsSync(srcHermes)) {
      const hermesRoot = path.join(tmpBase, 'hermes');
      stageExecutable(srcHermes, path.join(hermesRoot, 'build', 'bin', 'hermesc'));
      process.env.REACT_NATIVE_OVERRIDE_HERMES_DIR = hermesRoot;
    }
  }

  // 2. Meta fb-dotslash (React Native DevTools)
  try {
    const dotslashModulePath = require.resolve('fb-dotslash');
    const srcDotslash = require(dotslashModulePath);
    if (typeof srcDotslash === 'string' && fs.existsSync(srcDotslash)) {
      const dstDotslash = stageExecutable(srcDotslash, path.join(tmpBase, 'bin', 'dotslash'));
      if (require.cache[dotslashModulePath]) {
        require.cache[dotslashModulePath].exports = dstDotslash;
      }
    }
  } catch {
    // fb-dotslash opcional
  }
}

require('@expo/cli');
