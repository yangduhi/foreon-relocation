import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const srcDir = path.join(repoRoot, 'src');

function collectTestFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTestFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.test.ts')) {
      results.push(full);
    }
  }
  return results.sort();
}

const testFiles = collectTestFiles(srcDir);
if (testFiles.length === 0) {
  console.error('No *.test.ts files found under src/');
  process.exit(1);
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'foreon-test-'));
const entryFile = path.join(tmpDir, 'entry.ts');
const bundleFile = path.join(tmpDir, 'suite.mjs');

try {
  const imports = testFiles
    .map((f) => `import ${JSON.stringify(f)};`)
    .join('\n');
  fs.writeFileSync(entryFile, `${imports}\n`, 'utf8');

  await build({
    entryPoints: [entryFile],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: bundleFile,
    logLevel: 'error',
    absWorkingDir: repoRoot,
  });

  execFileSync(process.execPath, ['--test', bundleFile], {
    cwd: repoRoot,
    stdio: 'inherit',
    env: {
      ...process.env,
      TZ: 'Asia/Seoul',
    },
  });
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
