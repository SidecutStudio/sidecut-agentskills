import { readdirSync, readFileSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { join } from 'node:path';
import { expect, test } from 'vitest';

// A consumer installs only this package's declared dependencies, so a bundle that imports a dev
// dependency (smol-toml in 2.28.0) fails to start there with ERR_MODULE_NOT_FOUND.
const root = join(import.meta.dirname, '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
  dependencies?: Record<string, string>;
};
const declared = new Set(Object.keys(pkg.dependencies ?? {}));
const builtins = new Set(builtinModules);
const IMPORT =
  /(?:^|[;\n}])\s*(?:import|export)\s*(?:[\w$*{},\s]+?\s*from\s*)?["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']\s*\)/g;

function packageOf(specifier: string): string {
  const parts = specifier.split('/');
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : (parts[0] ?? specifier);
}

const bundles = [
  ...readdirSync(join(root, 'bin'))
    .filter((name) => name.endsWith('.mjs'))
    .map((name) => join('bin', name)),
  join('plugins', 'sidecut-agentskills', 'scripts', 'server.mjs'),
];

test.each(bundles)('%s imports only builtins and declared dependencies', (file) => {
  const text = readFileSync(join(root, file), 'utf8');
  const outside = new Set<string>();
  for (const match of text.matchAll(IMPORT)) {
    const specifier = match[1] ?? match[2] ?? '';
    if (specifier.startsWith('.') || specifier.startsWith('/')) continue;
    if (specifier.startsWith('node:') || builtins.has(specifier)) continue;
    if (!declared.has(packageOf(specifier))) outside.add(specifier);
  }
  expect([...outside]).toEqual([]);
});

test('the import scan finds a dev dependency import', () => {
  const sample = 'import { a } from "node:fs";\nimport { parse } from "smol-toml";\n';
  const found = [...sample.matchAll(IMPORT)].map((m) => m[1] ?? m[2]);
  expect(found).toContain('smol-toml');
});
