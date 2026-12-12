// Repo kinds: a plugin repo, an app, a marketplace, an ops repo, a site or a data repo. Each kind
// keeps one set of docs: its AGENTS.md comes from templates/kinds/<kind>.md.tmpl, whose sections it
// keeps in the same order, and every other file in the set from templates/kinds/files/.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderFile } from '../../scaffold.ts';
import { current, packageConfig } from '../../settings.ts';
import {
  SIDECUT_DOCS,
  SOLO_BLOCK,
  SOLO_END,
  SOLO_HEADINGS,
  SOLO_START,
  soloBlockOf,
  soloSettings,
} from '../../sidecut-profile.ts';
import { generatedFiles, repoFiles } from '../docs/docs.ts';
import { parseMarkdown, sections } from '../docs/markdown.ts';
import { checkSoloSettings } from '../repo/solo.ts';
import type { Fleet } from './fleet.ts';
import { repoName } from './fleet.ts';
import type { Report } from './report.ts';

export const KINDS = ['plugin', 'app', 'marketplace', 'ops', 'site', 'data'] as const;
export type Kind = (typeof KINDS)[number];

/** The kinds whose AGENTS.md comes from a kind template: all but plugin repos and data. */
export type AgentsKind = Exclude<Kind, 'plugin' | 'data'>;

export type KindFound = { kind: Kind; how: 'declared' | 'listed' | 'inferred' };

/** What each doc in a set is for, said in the message when it's missing. */
const DOC_JOBS: Record<string, string> = {
  'README.md': 'what it is and how to use it, for the people who use it',
  'AGENTS.md': 'the map, commands, layout, rules and decisions for agents working in it',
  'CLAUDE.md': 'the one line `@AGENTS.md`',
  'PRODUCT.md': "who it's for and the decisions that shape it",
  'CHANGELOG.md': 'what changed in each version',
  'docs/architecture.md': 'its parts and where code and data live',
  'docs/development.md': 'local setup and tests',
  'docs/shipping.md': 'merging, deploys and dependencies',
  'docs/settings.md': 'every setting and where it lives',
};

/** The docs each kind keeps, every one of them required. */
export const DOC_SETS: Record<Kind, string[]> = {
  plugin: ['README.md', 'AGENTS.md', 'CLAUDE.md', 'CHANGELOG.md'],
  app: [
    'README.md',
    'AGENTS.md',
    'CLAUDE.md',
    'PRODUCT.md',
    'docs/architecture.md',
    'docs/development.md',
    'docs/shipping.md',
    'docs/settings.md',
  ],
  site: ['README.md', 'AGENTS.md', 'CLAUDE.md', 'PRODUCT.md'],
  marketplace: ['README.md', 'AGENTS.md', 'CLAUDE.md', 'CHANGELOG.md'],
  ops: ['README.md', 'AGENTS.md', 'CLAUDE.md'],
  data: ['README.md'],
};

/** Docs any kind may add to its set: the lines meant to sell, approved and rejected. */
const OPTIONAL_DOCS = ['VOICE.md'];

/** The domain model and decision records, created when first needed: `docs/domain.md`, one file per context under `docs/domain/`, and `docs/decisions/NNNN-<slug>.md`. */
const DOMAIN_DOC = /^docs\/(?:domain\.md|domain\/[a-z0-9-]+\.md|decisions\/\d{4}-[a-z0-9-]+\.md)$/;

/** Docs the house style already allows beside the set: the licence and the security policy. */
const ALLOWED_DOC = /^(LICENSE|LICENCE|COPYING|SECURITY)(\.[\w-]+)?$/i;

function readJson(path: string): Record<string, unknown> | null {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
  } catch {
    return null;
  }
}

const SITE_TOOLS = ['astro', 'next', '@docusaurus/core', 'vitepress', '@11ty/eleventy'];

/** Where a plugin repo kept its manifest before the plugin moved into `plugins/<plugin-id>/`. */
const ROOT_MANIFESTS = ['.claude-plugin/plugin.json', '.codex-plugin/plugin.json'];

/**
 * The root manifest of a plugin repo in the old layout: a plugin manifest at the top, with `skills/`
 * or `commands/` beside it and no `plugins/` folder. Null for any other repo.
 */
export function rootPluginManifest(root: string): string | null {
  if (existsSync(join(root, 'plugins'))) return null;
  if (!['skills', 'commands'].some((dir) => existsSync(join(root, dir)))) return null;
  return ROOT_MANIFESTS.find((file) => existsSync(join(root, file))) ?? null;
}

/**
 * The repo's kind: what `package.json` (or `web/package.json`) declares, else the fleet's repo
 * index, else a guess from its files. `ships` says the repo exists to ship one plugin.
 */
export function repoKind(
  root: string,
  fleet: Fleet | null,
  ships: boolean,
  report: Report,
): KindFound {
  const rootPkg = readJson(join(root, 'package.json'));
  const webPkg = readJson(join(root, 'web', 'package.json'));
  for (const [file, pkg] of [
    ['package.json', rootPkg],
    ['web/package.json', webPkg],
  ] as const) {
    const declared = packageConfig(pkg).kind;
    if (declared === undefined) continue;
    if (KINDS.includes(declared as Kind)) return { kind: declared as Kind, how: 'declared' };
    report.add(
      'REPO_KIND',
      file,
      undefined,
      `The kind in ${file} is "${String(declared)}", which isn't a repo kind.`,
      `Use one of ${KINDS.join(', ')}.`,
    );
  }
  const listed = fleet?.kinds.get(repoName(root));
  if (listed && KINDS.includes(listed as Kind)) return { kind: listed as Kind, how: 'listed' };
  if (ships || rootPluginManifest(root)) return { kind: 'plugin', how: 'inferred' };
  const market = readJson(join(root, '.claude-plugin', 'marketplace.json'));
  if (existsSync(join(root, 'bundled')) || ((market?.plugins as unknown[]) ?? []).length > 1)
    return { kind: 'marketplace', how: 'inferred' };
  if (existsSync(join(root, '.github', 'actions'))) return { kind: 'ops', how: 'inferred' };
  const hasSitemap =
    existsSync(join(root, 'public', 'sitemap.xml')) ||
    existsSync(join(root, 'web', 'public', 'sitemap.xml'));
  const pkg = rootPkg ?? webPkg;
  if (!pkg) {
    if (hasSitemap || existsSync(join(root, 'web', 'index.html')))
      return { kind: 'site', how: 'inferred' };
    return { kind: 'data', how: 'inferred' };
  }
  const deps = { ...(pkg.dependencies as object), ...(pkg.devDependencies as object) };
  if (SITE_TOOLS.some((tool) => tool in deps) || hasSitemap)
    return { kind: 'site', how: 'inferred' };
  if (
    !rootPkg &&
    webPkg &&
    !existsSync(join(root, 'backend')) &&
    !existsSync(join(root, 'server')) &&
    !existsSync(join(root, 'api'))
  )
    return { kind: 'site', how: 'inferred' };
  // A corpus can use npm to validate its data without having an app to run.
  if (
    rootPkg?.private === true &&
    !webPkg &&
    !rootPkg.main &&
    !rootPkg.bin &&
    !rootPkg.exports &&
    !rootPkg.workspaces &&
    !(rootPkg.scripts as Record<string, unknown> | undefined)?.start &&
    !['app', 'src', 'api', 'backend', 'server', 'server.js'].some((dir) =>
      existsSync(join(root, dir)),
    ) &&
    Object.keys((rootPkg.dependencies as object) ?? {}).length === 0 &&
    existsSync(join(root, 'fixtures')) &&
    existsSync(join(root, 'records'))
  )
    return { kind: 'data', how: 'inferred' };
  return { kind: 'app', how: 'inferred' };
}

/**
 * The kind's AGENTS.md template, with the workflow's block when the profile has one: the block naming
 * the settings file the repo at `root` keeps, and the current one for a new repo.
 */
export function kindTemplate(kind: AgentsKind, root?: string): string {
  const solo = current().workflow === 'solo';
  return renderFile(`kinds/${kind}.md.tmpl`, {
    workflowBlock: solo ? `\n\n${root ? soloBlockOf(root) : SOLO_BLOCK}` : '',
  });
}

/** The H2 headings a kind's AGENTS.md keeps, in order, leaving out the workflow's own. */
export function kindSections(kind: AgentsKind): string[] {
  const doc = parseMarkdown('AGENTS.md', kindTemplate(kind));
  return sections(doc).map((h) => h.text);
}

/** The skeleton a missing doc starts from, with each section's job in one line. */
export function docTemplate(
  kind: Exclude<Kind, 'plugin'>,
  file: string,
  name: string,
  root?: string,
): string {
  if (file === 'AGENTS.md' && kind !== 'data') return `${kindTemplate(kind, root)}\n`;
  return renderFile(`kinds/files/${file}.tmpl`, { name });
}

/** Markdown at the root or under docs/, where a repo's docs live. */
function isDoc(file: string): boolean {
  return /\.(md|mdx|markdown)$/i.test(file) && (!file.includes('/') || file.startsWith('docs/'));
}

/**
 * The kind's doc set: a missing file fails, and fixes to its skeleton; any other doc at the root or
 * under docs/ is a stray, an advisory, since only the owner can say where its facts belong.
 * A plugin repo's layout rule already names its missing files, so only its strays are checked here.
 */
export function checkDocSet(root: string, kind: Kind, report: Report): void {
  const set = DOC_SETS[kind];
  const name = repoName(root);
  if (kind !== 'plugin')
    for (const file of set) {
      // CLAUDE.md has its own rule, which also checks what it says.
      if (file === 'CLAUDE.md' || existsSync(join(root, file))) continue;
      const what = `${/^[aeiou]/.test(kind) ? 'An' : 'A'} ${kind} repo keeps ${file}: ${DOC_JOBS[file]}.`;
      const skeleton = docTemplate(kind, file, name, root);
      report.add(
        'DOC_MISSING',
        file,
        undefined,
        `There is no ${file}. ${what}`,
        'Run `npm exec --no -- sidecut-sync --fix`, which starts it from the skeleton, then fill each section and drop the ones the repo has nothing for.',
        { what: `Started ${file} from the ${kind} skeleton.`, apply: (have) => have || skeleton },
      );
    }
  if (
    kind === 'plugin' &&
    !existsSync(join(root, 'docs', 'domain.md')) &&
    !existsSync(join(root, 'docs', 'domain'))
  )
    report.add(
      'STARTER_DOCS',
      'docs/domain.md',
      undefined,
      'There is no docs/domain.md, so the words the skills, tools and docs use for the same things are written down nowhere.',
      'Start docs/domain.md with a glossary of the terms the plugin uses (term, meaning, where it lives); a new repo from the template shows the shape.',
    );
  const studio = current().workflow === 'solo' ? SIDECUT_DOCS : [];
  const generated = generatedFiles(root);
  const keeps = (file: string) =>
    set.includes(file) ||
    OPTIONAL_DOCS.includes(file) ||
    ALLOWED_DOC.test(file) ||
    generated.has(file) ||
    // A plugin repo's layout names its release steps.
    (kind === 'plugin' && file === 'RELEASING.md') ||
    // Skill pages, which SKILL_DOCS checks, and the domain model and decision records.
    file.startsWith('docs/skills/') ||
    (['app', 'site', 'plugin', 'ops'].includes(kind) && DOMAIN_DOC.test(file)) ||
    studio.some((entry) => (entry.endsWith('/') ? file.startsWith(entry) : file === entry));
  for (const file of repoFiles(root).filter(isDoc))
    if (!keeps(file))
      report.add(
        'DOC_STRAY',
        file,
        undefined,
        `${file} isn't one of the ${kind} doc set's files (${[...set, ...OPTIONAL_DOCS].join(', ')}).`,
        "Merge it into one of the set's files, or delete it.",
      );
}

/** Whether `want` appears in `have` in the same order, with anything else allowed between. */
function inOrder(have: string[], want: string[]): boolean {
  let at = 0;
  for (const name of have) if (name === want[at]) at++;
  return at === want.length;
}

/** AGENTS.md with Solo's block written in, replacing the old one or added at the end. */
export function withSoloBlock(text: string, block: string): string {
  const start = text.indexOf(SOLO_START);
  const end = text.indexOf(SOLO_END);
  if (start >= 0 && end > start)
    return text.slice(0, start) + block + text.slice(end + SOLO_END.length);
  return `${text.replace(/\s*$/, '')}\n\n${block}\n`;
}

/** The checks every repo that isn't a plugin repo gets for its shape. */
export function checkShape(root: string, kind: Exclude<Kind, 'plugin'>, report: Report): void {
  checkDocSet(root, kind, report);
  const agents = join(root, 'AGENTS.md');
  if (kind === 'data') return;
  checkClaude(root, report);
  checkSoloSettings(root, report);
  if (!existsSync(agents)) return;
  const text = readFileSync(agents, 'utf8');
  const found = sections(parseMarkdown(agents, text)).map((h) => h.text);
  const want = kindSections(kind);
  if (!inOrder(found, want)) {
    const missing = want.filter((name) => !found.includes(name));
    report.add(
      'SHAPE_SECTIONS',
      'AGENTS.md',
      undefined,
      missing.length > 0
        ? `AGENTS.md has no ${missing.map((m) => `"${m}"`).join(', ')} section.`
        : `AGENTS.md has the ${kind} sections out of order.`,
      `Keep ${want.map((w) => `"${w}"`).join(', ')} in that order; the repo's own sections can go between them.`,
    );
  }
  checkSoloBlock(root, text, report);
}

/**
 * With Solo's settings in the repo, AGENTS.md carries Solo's block word for word (`SHAPE_SOLO`): an
 * empty pair of markers, old wording or no block at all leaves agents without the pointer to the
 * settings. A plugin repo's missing markers are `AGENTS_SOLO`'s, so `markersOnly` checks only a
 * block that is there.
 */
export function checkSoloBlock(
  root: string,
  text: string,
  report: Report,
  markersOnly = false,
): void {
  const file = soloSettings(root);
  if (current().workflow !== 'solo' || file === null) return;
  const block = soloBlockOf(root);
  if (text.includes(block)) return;
  const start = text.indexOf(SOLO_START);
  if (start < 0 && markersOnly) return;
  const end = text.indexOf(SOLO_END, start);
  const empty =
    start >= 0 && end > start && text.slice(start + SOLO_START.length, end).trim() === '';
  report.add(
    'SHAPE_SOLO',
    'AGENTS.md',
    undefined,
    empty
      ? `The ${SOLO_HEADINGS[0]} markers are empty, so agents aren't told to follow ${file}.`
      : start >= 0
        ? `The ${SOLO_HEADINGS[0]} block isn't the current wording.`
        : `AGENTS.md has no ${SOLO_HEADINGS[0]} block.`,
    'Run `sidecut-sync --fix`, which writes the current block.',
    {
      what: `Wrote the current ${SOLO_HEADINGS[0]} block.`,
      apply: (have) => withSoloBlock(have, block),
    },
  );
}

/** CLAUDE.md is the one line `@AGENTS.md`, so the two never drift. */
export function checkClaude(root: string, report: Report): void {
  const path = join(root, 'CLAUDE.md');
  const text = existsSync(path) ? readFileSync(path, 'utf8') : null;
  if (text?.trim() === '@AGENTS.md') return;
  if (text?.split('\n').some((line) => line.trim() === '@AGENTS.md')) {
    report.add(
      'SHAPE_CLAUDE',
      'CLAUDE.md',
      1,
      'CLAUDE.md says more than `@AGENTS.md`, so Claude Code reads text Codex never sees.',
      'Move the rest into AGENTS.md and leave the one line `@AGENTS.md`.',
    );
    return;
  }
  report.add(
    'SHAPE_CLAUDE',
    'CLAUDE.md',
    1,
    text === null
      ? 'There is no CLAUDE.md, so Claude Code never reads AGENTS.md.'
      : "CLAUDE.md doesn't import AGENTS.md, so the two can drift.",
    'Put an `@AGENTS.md` line at the top; `sidecut-sync --fix` adds it.',
    {
      what: 'Imported AGENTS.md at the top of CLAUDE.md.',
      apply: (have) => (have.trim() === '' ? '@AGENTS.md\n' : `@AGENTS.md\n\n${have}`),
    },
  );
}
