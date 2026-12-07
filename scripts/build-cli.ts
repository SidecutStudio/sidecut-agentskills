import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { buildSync } from 'esbuild';

const check = process.argv.includes('--check');
// Only the package's declared dependencies stay external: a consumer installs those with it. Dev
// dependencies the CLIs import (smol-toml) are bundled, or sidecut-check fails to start there.
const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as {
  dependencies?: Record<string, string>;
};
const external = Object.keys(pkg.dependencies ?? {}).flatMap((name) => [name, name + '/*']);
// Each CLI in bin/, and bin/evals-hash.mjs, the tree hash sidecut-evals imports so both repos hash
// a copy the same way.
const outputs = [
  ...['check', 'evals-stamp', 'icon', 'sync', 'version'].map((name) => ({
    entry: 'scripts/' + name + '.ts',
    path: 'bin/' + name + '.mjs',
  })),
  { entry: 'scripts/sidecut-eval.ts', path: 'bin/eval.mjs' },
  {
    entry: 'src/server/check/plugin/evals-stamp.ts',
    path: 'bin/evals-hash.mjs',
  },
];
for (const { entry, path } of outputs) {
  const result = buildSync({
    entryPoints: [entry],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node24',
    external,
    outfile: path,
    write: false,
  });
  const output = result.outputFiles[0];
  if (!output) throw new Error('Missing CLI output: ' + path);
  if (check) {
    if (!existsSync(path) || !readFileSync(path).equals(output.contents))
      throw new Error(path + ' is stale. Run npm run build.');
  } else {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, output.contents);
    if (path.startsWith('bin/')) chmodSync(path, 0o755);
  }
}
