// What only the `sidecut` profile uses: Sidecut Studio's delivery workflow (Sidecut Solo) and its
// private CI repo. Nothing here applies to a repo scaffolded with the defaults, and the portability
// test keeps these names out of every other shipped file. The profile's values live in settings.ts.

import { existsSync } from 'node:fs';
import { join } from 'node:path';

/** The settings file Sidecut Solo reads; its `required_checks` is the merge gate. */
export const SOLO_FILE = '.solo/config.toml';
/** Solo's personal overrides beside it, which a repo never commits (`.solo/*.local.toml`). */
export const SOLO_LOCAL_FILE = '.solo/config.local.toml';
/** The gitignore line that keeps every local settings file out of the repo. */
export const SOLO_LOCAL_IGNORE = '.solo/*.local.toml';
/** Solo's settings file before 0.49.0, still read for one release and reported as `SOLO_LEGACY`. */
export const SOLO_LEGACY_FILE = 'solo-workflow.toml';
export const SOLO_LEGACY_LOCAL_FILE = 'solo-workflow.local.toml';
/** The markers Sidecut Solo writes its AGENTS.md section between. */
export const SOLO_START = '<!-- solo-workflow:start -->';
export const SOLO_END = '<!-- solo-workflow:end -->';
/** The headings Solo has used for that section. */
export const SOLO_HEADINGS = ['Sidecut Solo', 'Solo Workflow'];
const soloBlockFor = (file: string) => `${SOLO_START}
## Sidecut Solo

Follow \`${file}\`. Use the relevant Solo skill, or \`solo\` to route the request.
${SOLO_END}`;
/**
 * The section Solo's project setup writes between the markers, word for word. Solo's own
 * agents-section reference carries the same text; change both together.
 */
export const SOLO_BLOCK = soloBlockFor(SOLO_FILE);
/** The same section in a repo whose settings are still in `solo-workflow.toml`. */
export const SOLO_LEGACY_BLOCK = soloBlockFor(SOLO_LEGACY_FILE);

/** The repo's Solo settings file, relative to the root: `.solo/config.toml` first, else the old name. */
export function soloSettings(root: string): string | null {
  if (existsSync(join(root, SOLO_FILE))) return SOLO_FILE;
  if (existsSync(join(root, SOLO_LEGACY_FILE))) return SOLO_LEGACY_FILE;
  return null;
}

/** The block a repo's AGENTS.md should carry: the one naming the settings file it keeps. */
export function soloBlockOf(root: string): string {
  return soloSettings(root) === SOLO_LEGACY_FILE ? SOLO_LEGACY_BLOCK : SOLO_BLOCK;
}

/**
 * Sidecut Home's shared house-rules pack: the folder inside Home's repo, and the newest Home tag
 * the profile knows. A Sidecut repo pins it under `[[packs]]`.
 */
export const HOUSE_RULES = {
  repo: 'sidecut-home',
  path: 'plugins/sidecut-home/assets/packs',
  pack: 'house-rules',
  tag: 'v0.9.0',
};
/**
 * The values Sidecut Home's Solo baseline (`plugins/sidecut-home/assets/baseline/solo.toml` in Home)
 * gives the keys a new repo's `.solo/config.toml` can't take from the template text alone: the
 * issue tracker and the Home release its house-rules pin starts at. Home's drift and its sync bot
 * move existing repos; keep these equal to the baseline so a new repo starts on it.
 */
/** Home's Solo baseline values the scaffold writes; move houseRulesRef with each Home release. */
export const SOLO_BASELINE = {
  issueTracker: 'Linear (team Sidecut Studio, key SC; one project per repo)',
  houseRulesRef: 'v0.18.3',
};
/** Sidecut Ops' check that a pull request's title is a Conventional Commit, run only on pull requests. */
export const PR_TITLE_CHECK = 'pr-title';
/**
 * Docs only the studio's own tools read, which a repo with this profile keeps beside its kind's doc
 * set: Pair Board's per-repo rules and the context packs Solo writes under `docs/`.
 */
export const SIDECUT_DOCS = ['pair-board.md', 'docs/context-packs/'];
/** The Solo skill that fills the section. */
export const SOLO_SETUP = 'Run solo-setup.';
/** Actions from Sidecut Studio's private CI repo, which a public repo can't load. */
export const PRIVATE_ACTIONS = /SidecutStudio\/sidecut-ops\/\.github\/actions\//;
/** How a generated AGENTS.md describes the profile's CI. */
export const CI_LAYOUT = "CI, using sidecut-ops' runner picker";

/** Sidecut Studio's own settings, the `sidecut` profile. */
export const SIDECUT_SETTINGS = {
  org: 'SidecutStudio',
  authorName: 'Sidecut Studio',
  authorUrl: 'https://sidecut.dev',
  homepage: 'https://sidecut.dev',
  prefix: 'sidecut-',
  marketplace: 'SidecutStudio/sidecut-plugins',
  ci: 'sidecut' as const,
  license: 'MIT',
  brandColor: '#FF6B00',
  brand: 'Sidecut',
  workflow: 'solo',
  houseStyle: '',
  voice: '',
  namespace: '',
};

/** The GitHub owner whose repos, with no answers file, are checked with this profile. */
export const SIDECUT_OWNER = SIDECUT_SETTINGS.org;

/** The profile's runner labels and CI app key, which only its own CI templates render. */
export const SIDECUT_CI_SNIPPETS: Record<string, string> = {
  ciLightRunner:
    '\'{"group":"sidecut-linux-x64","labels":["self-hosted","Linux","X64","sidecut-light"]}\'',
  ciReleaseLabels: '[self-hosted, Linux, X64, sidecut-ci]',
  // biome-ignore lint/suspicious/noTemplateCurlyInString: a GitHub Actions expression, not JS.
  ciAppKey: '${{ secrets.SIDECUT_CI_APP_KEY }}',
};

/**
 * Where the profile's fleet data lives: the checkout of this repo, beside the checked one, holds the
 * repo index and the map of which repo owns each shared fact.
 */
export const SIDECUT_FLEET = {
  home: 'sidecut-home',
  data: 'plugins/sidecut-home/assets/fleet',
  repos: 'repos.toml',
  owners: 'owners.toml',
};

/**
 * Names the profile has retired, with what replaces each. History (CHANGELOG.md) and tests may keep
 * them; runtime identifiers aren't prose, so only text people read is checked.
 */
export const SIDECUT_RETIRED: { re: RegExp; name: string; use: string; autofix?: boolean }[] = [
  // Only the written name: a URL, path or package name that still carries it is an identifier.
  {
    re: /(?<![\w/.@-])Veyla Labs(?![\w/-])/g,
    name: 'Veyla Labs',
    use: 'Sidecut Studio',
    autofix: true,
  },
  {
    re: /(?<![\w/.@-])Sidecut Workflows(?![\w/-])/g,
    name: 'Sidecut Workflows',
    use: 'Sidecut Solo',
  },
  { re: /(?<![\w/.@-])Ship Properly(?![\w/-])/g, name: 'Ship Properly', use: 'Sidecut Solo' },
];

/**
 * Where the profile's links may point outside its own owner: the hosts' docs and specs a skill needs
 * to operate, MCP and JSON Schema, and the docs and releases of tools the template configures. A
 * repo adds more under `sidecut.links` in package.json, each with its reason (`LINK_OUTSIDE`).
 */
export const SIDECUT_LINK_ALLOW: Record<string, string> = {
  'code.claude.com': 'Claude Code docs',
  'docs.claude.com': 'Claude docs',
  'docs.anthropic.com': 'Claude docs',
  'support.claude.com': 'Claude help',
  'claude.com': 'Claude docs',
  'github.com/anthropics/claude-code': 'Claude Code issues',
  'developers.openai.com': 'Codex and OpenAI docs',
  'platform.openai.com': 'OpenAI docs',
  'github.com/openai/codex': 'Codex issues',
  'antigravity.google': 'Antigravity docs and schema',
  'geminicli.com': 'Gemini CLI docs',
  'ai.google.dev': 'Gemini API docs',
  'github.com/google-gemini/gemini-cli': 'Gemini CLI issues',
  'modelcontextprotocol.io': 'MCP spec',
  'github.com/modelcontextprotocol': 'MCP SDKs',
  'json-schema.org': 'JSON Schema',
  'json.schemastore.org': 'JSON Schema store',
  'docs.github.com': 'GitHub docs',
  'github.com/trufflesecurity/trufflehog': 'secret scan the template runs',
  'github.com/cli/cli': 'gh, which the template installs',
  'github.com/actions': 'the GitHub Actions the template uses',
  'lefthook.dev': 'Lefthook, which the template configures',
  'github.com/evilmartians/lefthook': 'Lefthook, which the template configures',
  'vitest.dev': 'Vitest, which the template configures',
  'esbuild.github.io': 'esbuild, which builds the bundled server',
  'www.typescriptlang.org': 'TypeScript, which the template configures',
  'typescriptlang.org': 'TypeScript, which the template configures',
  'biomejs.dev': 'Biome, which the template configures',
  'lucide.dev': 'Lucide, which draws the icon',
  'nodejs.org': 'Node docs',
  'docs.npmjs.com': 'npm docs',
};

/** Sidecut Studio repositories that are intentionally public. */
export const PUBLIC_SIDECUT_REPOS = new Set(['sidecut-agentskills', 'sidecut-solo']);

/** Runner hostnames belonging to Sidecut Studio's private CI pool. */
export const SIDECUT_RUNNER_HOST_PATTERNS = [
  /\bsidecut-linux-x64-\d+\b/g,
  /\bafter[-]nine-mac-ci\b/g,
];

/** Links to private Sidecut GitHub repositories or internal Sidecut workspaces. */
export const SIDECUT_PRIVATE_GITHUB_LINK =
  /(?:https?:\/\/(?:raw\.githubusercontent\.com|api\.github\.com\/repos|github\.com)\/|(?:ssh:\/\/)?git@github\.com[:/]|github:)(SidecutStudio|SidecutDev)\/([A-Za-z0-9._-]+)/gi;
export const SIDECUT_PRIVATE_SITE_PATTERNS = [
  /https?:\/\/linear\.app\/sidecutstudio(?:\/[^\s"'`),;]*)?/gi,
];

/** Sidecut's house-rules pack at the Home release the Solo baseline pins, as Solo's settings declare it. */
export function houseRulesBlock(): string {
  return [
    '',
    '',
    "# Sidecut's house rules at a Home release. A public repo moves this entry to",
    '# .solo/config.local.toml, since it names a private repo.',
    '[[packs]]',
    `source = "ssh://git@github.com/${SIDECUT_SETTINGS.org}/${HOUSE_RULES.repo}.git"`,
    `ref = "${SOLO_BASELINE.houseRulesRef}"`,
    `path = "${HOUSE_RULES.path}"`,
    `pack = "${HOUSE_RULES.pack}"`,
  ].join('\n');
}
