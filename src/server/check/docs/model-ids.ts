// MODEL_ID: a model ID written into a skill, prompt, code or config. Hosts retire IDs often, and a
// pinned one keeps a skill or a reviewer on an old model, or breaks it once the ID is gone. A repo
// names a tier (fast, standard, deep) or the host's alias, and keeps any IDs in one tier table that
// maps tiers to models. This is advice, so it never fails a check.
import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { Report } from '../core/report.ts';
import { isVendored, repoFiles } from './docs.ts';

/**
 * Where an ID starts: not inside a longer word, name or path, except after Bedrock's `anthropic.`
 * prefix, a provider's prefix (`openai/`, `anthropic/` and the like) or Vertex's `models/` path.
 */
const PROVIDER = 'openai|anthropic|google|vertex_ai|bedrock|azure|openrouter|models';
const START = String.raw`(?:(?<=anthropic\.)|(?<=(?:^|[^\w-])(?:${PROVIDER})\/)|(?<![\w/.-]))`;
/** Vertex's `@<date>` and Bedrock's `:<n>` version, kept with the ID. */
const END = String.raw`(?:@[\w.]+|:\d+)?`;

/**
 * A provider's model ID: Claude's numbered names, with or without a family; OpenAI's GPT names
 * (numbered, open-weight, image, realtime and audio), ChatGPT's and the o-series with a size
 * suffix; and Gemini's numbered, experimental and embedding names. A family alias such as
 * `sonnet`, and tool names that only start the same way, aren't IDs.
 */
export const MODEL_ID = new RegExp(
  [
    String.raw`claude-(?:opus|sonnet|haiku|fable|instant)-\d[\w.-]*`,
    String.raw`claude-\d[\w.-]*`,
    String.raw`(?:chat)?gpt-(?:\d|oss|image|realtime|audio)[\w.-]*`,
    String.raw`gemini-(?:\d|exp|embedding)[\w.-]*`,
    String.raw`o\d-(?:mini|pro|preview|deep-research)\b[\w.-]*`,
  ]
    .map((id) => `${START}${id}${END}`)
    .join('|'),
  'g',
);
/** A bare o-series name in quotes, with optional provider prefix, on a line that names a model. */
const BARE_O_SERIES = new RegExp(String.raw`(?<=['"\`](?:(?:${PROVIDER})\/)?)o\d(?=['"\`])`, 'g');

const BINARY = /\.(?:png|jpe?g|gif|webp|ico|svg|woff2?|ttf|otf|zip|gz|wasm|pdf)$/i;
const CODE_OR_CONFIG =
  /\.(?:[cm]?[jt]sx?|py|rb|go|rs|swift|kt|sh|bash|zsh|ps1|json|jsonc|toml|ya?ml|tmpl|env|ini)$/i;
/** Text an agent reads as instructions: skills, agents, commands, references, rules, prompts, agent rules. */
const PROMPT_TEXT =
  /(?:^|\/)(?:plugins|skills|agents|commands|references|rules|prompts?)\/|(?:^|\/)(?:AGENTS(?:\.override)?|CLAUDE(?:\.local)?|GEMINI|SKILL)\.md$|prompt[^/]*$/i;
/** Folders of tests, evals and run records, which pin what they exercise or keep what was true. */
const TEST_DIRS =
  /(?:^|\/)(?:tests?|__tests__|__mocks__|__snapshots__|snapshots|testdata|spec|e2e|evals?|fixtures?|dogfood|records)\//;

/** Whether `file`, relative to the repo root, is where a model ID may be written. */
export function modelIdAllowed(file: string): boolean {
  const name = basename(file);
  return (
    TEST_DIRS.test(file) ||
    /\.(?:test|spec)\.[cm]?[jt]sx?$|_test\.(?:go|py)$|^test_.*\.py$|^conftest\.py$/.test(name) ||
    /^CHANGELOG(?:\.md)?$/i.test(name) ||
    // The one table that maps tiers to models, or models to their prices.
    /(?:^|[._-])(?:tiers?|models?|prices?|pricing)\.[\w.]+$/i.test(name) ||
    // Lockfiles and licences.
    /^(?:package-lock\.json|bun\.lockb?|pnpm-lock\.yaml|yarn\.lock|uv\.lock|Cargo\.lock)$/.test(
      name,
    ) ||
    /LICEN[SC]E/i.test(name)
  );
}

/**
 * Build output, whose IDs come from a source file this check reads on its own: an ESM bundle that
 * opens with the `createRequire` shim bundlers add or carries esbuild's `// src/…` source markers,
 * and minified files.
 */
export function isBundle(file: string, text: string): boolean {
  if (!/\.[cm]?js$/.test(file)) return false;
  if (/\.min\.[cm]?js$/.test(file)) return true;
  const head = text.split('\n', 5).join('\n');
  if (/^import\s*\{\s*createRequire\b/m.test(head)) return true;
  if (text.split('\n').some((l) => l.length > 2000 && (l.match(/;/g)?.length ?? 0) >= 5))
    return true;
  // esbuild marks where each source file starts; a hand-written file that opens with a path comment has one.
  const markers = text.match(/^\/\/ (?:src|lib|scripts|node_modules)\/\S+\.[cm]?[jt]sx?$/gm);
  if ((markers?.length ?? 0) >= 2) return true;
  return (
    markers?.length === 1 &&
    /^\/\/ (?:src|lib|scripts|node_modules)\/\S+\.[cm]?[jt]sx?$/m.test(head) &&
    /^var\s+[A-Za-z_$]|\/\* @__PURE__ \*\//m.test(text)
  );
}

/** Every model ID in `text`: its line and the ID. */
export function modelIds(text: string): { line: number; id: string }[] {
  const hits: { line: number; id: string }[] = [];
  text.split('\n').forEach((line, i) => {
    // A sentence's full stop isn't part of the ID.
    for (const m of line.matchAll(MODEL_ID))
      hits.push({ line: i + 1, id: m[0].replace(/\.+$/, '') });
    if (/model/i.test(line))
      for (const m of line.matchAll(BARE_O_SERIES)) hits.push({ line: i + 1, id: m[0] });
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
        'Name a tier (fast, standard, deep) or the host alias, and resolve it from one tier table; a file named for tiers, models or prices holds that table.',
      );
  }
}
