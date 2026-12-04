// MODEL_ID: a model ID written into a skill, prompt, code or config. Hosts retire IDs often, and a
// pinned one keeps a skill or a reviewer on an old model, or breaks it once the ID is gone. A repo
// names a tier (fast, standard, deep) or the host's alias, and keeps any IDs in one tier table that
// maps tiers to models. This is advice, so it never fails a check.
import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { isVendored, repoFiles } from './docs.ts';
import type { Report } from './report.ts';

/**
 * A provider's model ID: Claude's (`claude-<family>…`, `claude-<n>…`), OpenAI's (`gpt-<n>…`,
 * `gpt-oss…`, and o-series such as `o3-mini`, or a bare `o3` in quotes), and Gemini's
 * (`gemini-<n>…`). A family alias such as `sonnet`, and names like `claude-code`, aren't IDs.
 */
export const MODEL_ID = new RegExp(
  [
    String.raw`(?<![\w-])claude-(?:opus|sonnet|haiku|fable|instant)\b(?:-[\w.]+)*`,
    String.raw`(?<![\w-])claude-\d[\w.-]*`,
    String.raw`(?<![\w-])gpt-(?:\d|oss)[\w.-]*`,
    String.raw`(?<![\w-])gemini-(?:\d|pro\b|flash\b|ultra\b)[\w.-]*`,
    String.raw`(?<![\w-])o\d-(?:mini|pro|preview|deep-research)\b[\w.-]*`,
    String.raw`(?<=['"\x60])o\d(?=['"\x60])`,
  ].join('|'),
  'g',
);

const BINARY = /\.(?:png|jpe?g|gif|webp|ico|svg|woff2?|ttf|otf|zip|gz|wasm|pdf)$/i;
const CODE_OR_CONFIG =
  /\.(?:[cm]?[jt]sx?|py|rb|go|rs|swift|kt|sh|bash|zsh|ps1|json|jsonc|toml|ya?ml|tmpl|env|ini)$/i;
/** Text an agent reads as instructions: the plugin's own files, and prompt files anywhere. */
const PROMPT_TEXT = /(?:^|\/)(?:plugins|prompts?)\/|prompt/i;

/** Whether `file`, relative to the repo root, is where a model ID may be written. */
export function modelIdAllowed(file: string): boolean {
  const name = basename(file);
  return (
    // Tests and evals pin what they exercise; history and run records keep what was true.
    /(?:^|\/)(?:tests?|__tests__|evals?|fixtures?|dogfood|records)\//.test(file) ||
    /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(name) ||
    /^CHANGELOG/i.test(name) ||
    // The one table that maps tiers to models, or models to their prices.
    /tier|models?(?:[._-]|$)|pric(?:e|es|ing)(?:[._-]|$)/i.test(name) ||
    // Generated bundles, lockfiles and licences.
    name === 'server.mjs' ||
    file.startsWith('bin/') ||
    /\.min\.js$/.test(name) ||
    /^(?:package-lock\.json|bun\.lockb?|pnpm-lock\.yaml|yarn\.lock|uv\.lock|Cargo\.lock)$/.test(
      name,
    ) ||
    /LICEN[SC]E/i.test(name)
  );
}

/**
 * Build output: an ESM bundle opens with the `createRequire` shim bundlers add, and minified code
 * has lines no one wrote. Its IDs come from a source file this check reads on its own.
 */
export function isBundle(file: string, text: string): boolean {
  if (!/\.[cm]?js$/.test(file)) return false;
  if (/^import\s*\{\s*createRequire\b/.test(text.slice(0, 300))) return true;
  return text.split('\n').some((line) => line.length > 2000);
}

/** Every model ID in `text`: its line and the ID. */
export function modelIds(text: string): { line: number; id: string }[] {
  const hits: { line: number; id: string }[] = [];
  text.split('\n').forEach((line, i) => {
    // A sentence's full stop isn't part of the ID.
    for (const m of line.matchAll(MODEL_ID))
      hits.push({ line: i + 1, id: m[0].replace(/\.+$/, '') });
  });
  return hits;
}

/** One MODEL_ID advisory per line that writes out a model ID, outside tests, history and tier tables. */
export function checkModelIds(root: string, report: Report): void {
  for (const file of repoFiles(root)) {
    if (BINARY.test(file) || isVendored(file) || modelIdAllowed(file)) continue;
    if (!CODE_OR_CONFIG.test(file) && !PROMPT_TEXT.test(file)) continue;
    let text: string;
    try {
      text = readFileSync(join(root, file), 'utf8');
    } catch {
      continue;
    }
    if (isBundle(file, text)) continue;
    for (const hit of modelIds(text))
      report.add(
        'MODEL_ID',
        file,
        hit.line,
        `Writes out the model ID ${hit.id}. Hosts retire IDs, and a pinned one keeps this on an old model or breaks it once the ID is gone.`,
        'Name a tier (fast, standard, deep) or the host alias, and resolve it from one tier table; a file whose name says tier, models or prices holds that table.',
      );
  }
}
