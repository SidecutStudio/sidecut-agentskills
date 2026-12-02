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
/**
 * esbuild's shim for a `require()` of an external package: `var __require = ...typeof require`,
 * renamed to one letter when minified. Every external `require("x")` becomes a call to it.
 */
const REQUIRE_SHIM =
  /\bvar\s+([\w$]+)\s*=\s*(?:\/\*\s*@__PURE__\s*\*\/\s*)?\(+[\w$]*\)?\s*=>\s*typeof require\b/;

/** Every package a bundle loads: static and dynamic imports, and `require()` through the shim or directly. */
function specifiers(text: string): string[] {
  const found = [...text.matchAll(IMPORT)].map((m) => m[1] ?? m[2] ?? '');
  const names = ['require', REQUIRE_SHIM.exec(text)?.[1]].filter((n): n is string => Boolean(n));
  for (const name of new Set(names)) {
    // A call, not text inside a string, such as the code ajv writes for its validators.
    const call = new RegExp(
      `(?<![\\w$.'"\`])${name.replace(/\$/g, '\\$')}\\(\\s*["']([^"']+)["']\\s*\\)`,
      'g',
    );
    for (const m of text.matchAll(call)) found.push(m[1] ?? '');
  }
  return found;
}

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
  for (const specifier of specifiers(text)) {
    if (specifier.startsWith('.') || specifier.startsWith('/')) continue;
    if (specifier.startsWith('node:') || builtins.has(specifier)) continue;
    if (!declared.has(packageOf(specifier))) outside.add(specifier);
  }
  expect([...outside]).toEqual([]);
});

test('the import scan finds a dev dependency import', () => {
  const sample = 'import { a } from "node:fs";\nimport { parse } from "smol-toml";\n';
  expect(specifiers(sample)).toContain('smol-toml');
});

test('the scan finds minified imports and requires through the shim, not require text in a string', () => {
  // What esbuild writes, minified, for an import, a namespace import, a re-export, a dynamic import
  // and a require() of external packages.
  const minified =
    'var e=(r=>typeof require<"u"?require:typeof Proxy<"u"?new Proxy(r,{get:(o,t)=>(typeof require<"u"?require:o)[t]}):r)(function(r){if(typeof require<"u")return require.apply(this,arguments);throw Error(\'Dynamic require of "\'+r+\'" is not supported\')});import{parse as a}from"smol-toml";import f,*as i from"zod";export*from"esbuild";var s=e("lefthook"),x=await import("vitest");t.code=\'require("ajv/dist/runtime/equal").default\';';
  expect(specifiers(minified).sort()).toEqual([
    'esbuild',
    'lefthook',
    'smol-toml',
    'vitest',
    'zod',
  ]);
  const plain =
    'var __require = /* @__PURE__ */ ((x2) => typeof require !== "undefined" ? require : x2)(function(x2) {});\nvar x = __require("lefthook");\nconst y = require("typescript");\n';
  expect(specifiers(plain).sort()).toEqual(['lefthook', 'typescript']);
});
