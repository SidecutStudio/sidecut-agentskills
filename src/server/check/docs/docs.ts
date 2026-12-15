// Rules over the text of a whole repo, of any kind: links, retired names, dated notes, dead and
// pointer-only files, copies, line budgets, facts another repo owns and weak copy. Exact rules
// block; the heuristic ones are advisories (see ADVISORY_CODES).
import { existsSync, lstatSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, posix } from 'node:path';
import { current, escapeRegExp, packageConfig } from '../../settings.ts';
import {
  HOUSE_RULES,
  PUBLIC_SIDECUT_REPOS,
  SIDECUT_LINK_ALLOW,
  SIDECUT_PRIVATE_GITHUB_LINK,
  SIDECUT_PRIVATE_SITE_PATTERNS,
  SIDECUT_RETIRED,
  SIDECUT_RUNNER_HOST_PATTERNS,
  SOLO_FILE,
  soloSettings,
} from '../../sidecut-profile.ts';
import {
  type Fleet,
  git,
  ignoredBy,
  isHostedOnly,
  readGitignore,
  readToml,
  repoName,
  repoOwner,
  trackedFiles,
} from '../core/fleet.ts';
import type { Kind } from '../core/kinds.ts';
import type { Report } from '../core/report.ts';
import { checkLinks, parseMarkdown, prose } from './markdown.ts';

/** A Solo settings file, where a `[[packs]]` entry may name Sidecut Home's repo as its source. */
const SOLO_SETTINGS_FILE = /^\.solo\/config(?:\.local)?\.toml$/;
/** A pack entry's `source = "..."` line. */
const HOUSE_RULES_SOURCE = /^\s*source\s*=\s*(["'])[^"']*\1\s*(?:#.*)?$/;

/** The indexes of the lines inside a `[[packs]]` table, up to the next table header. */
export function packsLines(text: string): Set<number> {
  const inside = new Set<number>();
  let packs = false;
  text.split('\n').forEach((line, i) => {
    const header = /^\s*\[\[?\s*([^\]]+?)\s*\]\]?\s*(?:#.*)?$/.exec(line);
    if (header) packs = /^\s*\[\[/.test(line) && header[1] === 'packs';
    else if (packs) inside.add(i);
  });
  return inside;
}

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.next', '.output', '.vercel']);
const TEXT = /\.(md|mdx|markdown|txt|html?|astro|ts|tsx|js|mjs|cjs|jsx|json|toml|ya?ml|css|sh)$/i;
const MARKDOWN = /\.(md|mdx|markdown)$/i;
const PROSE = /\.(md|mdx|markdown|txt|html?|astro)$/i;

/** Every file in the repo: git's tracked and unignored files, or a walk when it isn't a checkout. */
export function repoFiles(root: string): string[] {
  const tracked = trackedFiles(root);
  if (tracked) return tracked.filter((file) => lstatSync(join(root, file)).isFile());
  const gitignore = readGitignore(root);
  const walk = (dir: string): string[] =>
    readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
      const path = dir ? `${dir}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name) || ignoredBy(gitignore, path)) return [];
        return walk(path);
      }
      return entry.isFile() && !ignoredBy(gitignore, path) ? [path] : [];
    });
  return walk('');
}

/**
 * Files another tool writes and owns: skills a skills manager installs into each host's folder, and
 * an app builder's own plans. They're checked where they come from.
 */
export function isVendored(file: string): boolean {
  return (
    /^(\.agents|\.claude|\.codex|\.cursor|\.gemini)\/skills\//.test(file) ||
    file.startsWith('.lovable/') ||
    // A marketplace's bundled copies of other repos' plugins.
    file.startsWith('bundled/')
  );
}

/**
 * Files under a top-level `.agents/` that git doesn't track. Agent hosts put copies of plugins and
 * skills there, which are checked where they come from; a tracked file, such as the install source's
 * `.agents/plugins/marketplace.json`, is still the repo's, even under an ignore rule. A new file there
 * is checked once it is added. Without git, nothing is skipped.
 */
export function hostCopies(root: string): (file: string) => boolean {
  const none = () => false;
  if (!existsSync(join(root, '.agents'))) return none;
  if (git(root, 'rev-parse', '--show-toplevel') === undefined) return none;
  const under = (file: string) => file.startsWith('.agents/');
  const tracked = new Set(
    (git(root, 'ls-files', '-z', '--cached', '--', '.agents') ?? '').split('\0').filter(Boolean),
  );
  return (file) => under(file) && !tracked.has(file);
}

/** History and tests, which may keep old names, dates and facts as they were. */
export function isHistoryOrTest(file: string): boolean {
  return (
    /(^|\/)CHANGELOG[^/]*$/i.test(file) ||
    /(^|\/)(tests?|__tests__|e2e|fixtures|examples?)\//.test(file) ||
    /(^|\/)(archive|records|[\w-]*history)\//i.test(file) ||
    /\.(test|spec)\.[cm]?[jt]sx?$/.test(file)
  );
}

/** Text people read about the product outside the repo: READMEs, and a site's pages. */
function isPublicCopy(file: string, kind: Kind): boolean {
  if (/(^|\/)README[^/]*\.mdx?$/i.test(file)) return true;
  return (
    kind === 'site' &&
    (/^(?:web\/)?(src|content|public|pages|app)\//.test(file) ||
      /^(?:web\/)?index\.html$/.test(file)) &&
    PROSE.test(file)
  );
}

type Text = { file: string; text: string };

function read(root: string, file: string, maxBytes = 2_000_000): string | null {
  try {
    if (statSync(join(root, file)).size > maxBytes) return null;
    return readFileSync(join(root, file), 'utf8');
  } catch {
    return null;
  }
}

const MONTH =
  '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\.?';
/** A note that pins guidance to the day someone looked, which goes stale the day after. */
export const DATED = new RegExp(
  `\\b(?:(?:accurate )?as of|read on|checked on|verified on|last (?:checked|verified|updated|reviewed|read)(?: on)?)\\s+(?:\\d{4}-\\d{2}-\\d{2}|\\d{1,2} ${MONTH} \\d{4}|${MONTH} (?:\\d{1,2},? )?\\d{4})`,
  'i',
);

/** Stock phrases and hedges: copy that says nothing a reader can check. */
export const WEAK_COPY =
  /\b(seamless(?:ly)?|leverag(?:e|es|ing)|robust|cutting[- ]edge|game[- ]chang\w*|unlock(?:s|ing)? the|empower\w*|best[- ]in[- ]class|world[- ]class|effortless(?:ly)?|supercharg\w*|next[- ]level|harness(?:es|ing)? the power|in today's fast[- ]paced|delv(?:e|es|ing) into|revolutioni[sz]\w*|it(?:'s| is) worth noting|might potentially|arguably|please note that|needless to say|rest assured)\b/i;

/** Lines that describe the person behind the work, which public copy never does. */
export const OWNER_DESCRIBED =
  /\b((?:by|from|I'm|I am|as) (?:a |an |one )?(?:solo (?:maker|founder|developer|dev|builder)|non[- ]technical founder|self[- ]taught (?:developer|maker|founder)|indie hacker)|(?:I'm|I am|who is|who's) not a (?:trained |professional |real )?developer|built by one person|one[- ](?:person|man|woman) (?:studio|shop|company) behind)\b/i;

/** Files a host loads by name, which nothing else needs to link to. */
function hostLoaded(file: string): boolean {
  const name = basename(file);
  return (
    !file.includes('/') ||
    /^(SKILL|AGENTS|CLAUDE|GEMINI|README|CHANGELOG|LICENSE|SECURITY|CONTRIBUTING)(\.[\w-]+)?\.mdx?$/i.test(
      name,
    ) ||
    /^(\.github|\.claude|\.agents|\.codex|\.cursor|evals)\//.test(file) ||
    // Skill pages are found by the skill's name, like a host finds SKILL.md.
    file.startsWith('docs/skills/') ||
    /(^|\/)(agents|commands|rules)\/[^/]+\.md$/.test(file)
  );
}

/** Runs every whole-repo text rule. */
export function checkDocs(root: string, kind: Kind, fleet: Fleet | null, report: Report): void {
  const copied = hostCopies(root);
  const files = repoFiles(root).filter(
    (file) => !file.split('/').some((p) => SKIP_DIRS.has(p)) && !isVendored(file) && !copied(file),
  );
  const texts: Text[] = files
    .filter((file) => TEXT.test(file) || /(^|\/)LICENSE[^/]*$/.test(file))
    .flatMap((file) => {
      // Saved runs can carry multi-megabyte JSON transcripts.
      const maxBytes = kind === 'data' && /\.json$/i.test(file) ? 10_000_000 : undefined;
      const text = read(root, file, maxBytes);
      return text === null ? [] : [{ file, text }];
    });
  const markdown = texts.filter((t) => MARKDOWN.test(t.file));
  for (const t of markdown)
    if (!isHistoryOrTest(t.file))
      checkLinks(parseMarkdown(join(root, t.file), t.text), t.file, root, report);
  // A data repo's notes and records are its history.
  if (kind !== 'data') {
    checkRetired(texts, report);
    checkDated(markdown, report);
  }
  checkPointers(markdown, report);
  if (kind !== 'data') checkOrphans(markdown, texts, report);
  checkBudgets(markdown, kind, report);
  checkNestedInstructions(files, report);
  checkGateCopies(markdown, report);
  checkSmallRefs(markdown, texts, report);
  checkRootOneSkill(files, texts, report);
  checkDuplicates(root, markdown, report);
  checkCopy(texts, kind, report);
  checkLeaks(root, kind, texts, fleet, report);
  checkOutsideLinks(root, kind, files, texts, report);
  checkOwnedFacts(root, markdown, texts, fleet, report);
}

/** A link in Markdown, a template or YAML, with no host or placeholder part to read past. */
const OUTSIDE_URL = /https?:\/\/[^\s)"'`<>\]|]+/g;
const LINK_FILE = /\.(md|mdx|markdown|ya?ml)$|\.tmpl$/i;
const OUTSIDE_SKIP =
  /^(localhost|127\.|0\.0\.0\.0|\[|.*\.(example|test|invalid|local)$|(.*\.)?example\.(com|org|net)$)/i;

/**
 * Links outside the repo's own owner in files that ship or are public, under the sidecut profile:
 * a pattern taken from another project is written as our own rule, so only the hosts' docs, specs
 * and the template's tools are linked. A repo allows more under `sidecut.links` in package.json, each with its reason.
 */
function checkOutsideLinks(
  root: string,
  kind: Kind,
  files: string[],
  texts: Text[],
  report: Report,
): void {
  const s = current();
  if (s.profile !== 'sidecut' || kind === 'data') return;
  let pkg: unknown = null;
  try {
    pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  } catch {
    pkg = null;
  }
  const bareOf = (u: string) =>
    u
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .replace(/\/+$/, '');
  const links = packageConfig(pkg).links ?? {};
  for (const [key, reason] of Object.entries(links))
    if (!String(reason ?? '').trim())
      report.add(
        'LINK_OUTSIDE',
        'package.json',
        undefined,
        `sidecut.links allows ${key} with no reason.`,
        'Say why the repo links there, such as the framework or tool it works with.',
      );
  const allow = [...Object.keys(SIDECUT_LINK_ALLOW), ...Object.keys(links), s.homepage, s.authorUrl]
    .filter(Boolean)
    .map(bareOf);
  const own = s.org.toLowerCase();
  const allowed = (url: string): boolean => {
    let bare = bareOf(url.replace(/[.,;:!?*]+$/, ''));
    // raw files and the API name the same owner and repo as github.com.
    bare = bare
      .replace(/^raw\.githubusercontent\.com\//, 'github.com/')
      .replace(/^api\.github\.com\/repos\//, 'github.com/');
    const host = bare.split('/')[0] ?? '';
    const path = bare.split('/').slice(1);
    if (OUTSIDE_SKIP.test(host) || /[{$<]/.test(host)) return true;
    if (host === 'github.com' && (path[0] === own || /^[{$<]/.test(path[0] ?? ''))) return true;
    return allow.some(
      (a) =>
        bare === a ||
        bare.startsWith(`${a}/`) ||
        (!a.includes('/') && (host === a || host.endsWith(`.${a}`))),
    );
  };
  const isPublicRepo = isPublicRepository(root);
  const inScope = (file: string): boolean =>
    LINK_FILE.test(file) &&
    isShippedOrPublic(file, kind, isPublicRepo) &&
    !REAL_TEST_FILE.test(file) &&
    !(!file.startsWith('plugins/') && HISTORY_DIR.test(file)) &&
    !file.startsWith('dogfood/');
  const sources: Text[] = [
    ...texts.filter((t) => inScope(t.file)),
    ...files
      .filter((f) => /\.tmpl$/i.test(f) && inScope(f))
      .flatMap((file) => {
        const text = read(root, file);
        return text === null ? [] : [{ file, text }];
      }),
  ];
  for (const t of sources) {
    const md = MARKDOWN.test(t.file);
    const doc = md ? parseMarkdown(t.file, t.text) : null;
    t.text.split('\n').forEach((line, i) => {
      if (doc?.inCode[i]) return;
      for (const m of (md ? prose(line) : line).matchAll(OUTSIDE_URL)) {
        if (allowed(m[0])) continue;
        report.add(
          'LINK_OUTSIDE',
          t.file,
          i + 1,
          `Links to ${m[0].replace(/[.,;:!?]+$/, '')}, outside ${s.org} and the hosts' docs.`,
          "Write the idea as this repo's own rule and drop the link, or allow the domain under sidecut.links in package.json with its reason.",
        );
        return;
      }
    });
  }
}

function checkRetired(texts: Text[], report: Report): void {
  if (current().workflow !== 'solo') return;
  for (const t of texts) {
    if (isHistoryOrTest(t.file) || !(PROSE.test(t.file) || /(^|\/)LICENSE[^/]*$/.test(t.file)))
      continue;
    t.text.split('\n').forEach((line, i) => {
      for (const name of SIDECUT_RETIRED) {
        name.re.lastIndex = 0;
        if (!name.re.test(line)) continue;
        report.add(
          'STALE_NAME',
          t.file,
          i + 1,
          `Names ${name.name}, which is retired.`,
          `Use ${name.use}. Only CHANGELOG history and tests keep the old name.`,
          name.autofix
            ? {
                what: `Replaced ${name.name} with ${name.use}.`,
                apply: (text) => text.replace(name.re, name.use),
              }
            : undefined,
        );
      }
    });
  }
}

function checkDated(markdown: Text[], report: Report): void {
  for (const t of markdown) {
    if (isHistoryOrTest(t.file)) continue;
    const doc = parseMarkdown(t.file, t.text);
    doc.lines.forEach((line, i) => {
      if (!doc.inCode[i] && DATED.test(prose(line)))
        report.add(
          'STALE_DATED',
          t.file,
          i + 1,
          'A dated "as of" note, which is stale the day after it was written.',
          'Say what is true now and drop the date; link to the source so it can be read again.',
        );
    });
  }
}

/** A Markdown file that only sends the reader somewhere else. */
function checkPointers(markdown: Text[], report: Report): void {
  for (const t of markdown) {
    if (/^(CLAUDE|GEMINI)\.md$/i.test(basename(t.file)) || isHistoryOrTest(t.file)) continue;
    const doc = parseMarkdown(t.file, t.text);
    // Frontmatter makes it a data file, such as an eval grader, not a page.
    if (doc.frontmatter) continue;
    const body = doc.lines.filter(
      (line, i) =>
        !doc.inCode[i] && line.trim() !== '' && !/^#{1,6} /.test(line) && !/^<!--.*-->$/.test(line),
    );
    const hasCode = doc.lines.some((line, i) => doc.inCode[i] && /^\s*```/.test(line));
    if (hasCode) continue;
    const pointer =
      body.length <= 2 &&
      body.every((line) => /\]\([^)]+\)|^@\S+/.test(line)) &&
      body
        .join(' ')
        .replace(/\[[^\]]*\]\([^)]*\)|@\S+/g, '')
        .split(/\s+/)
        .filter(Boolean).length <= 12;
    if (body.length === 0 || pointer)
      report.add(
        'DEAD_POINTER',
        t.file,
        1,
        body.length === 0 ? 'The file has no text.' : 'The file only points to another one.',
        'Remove it and link to the real file where this one was linked.',
      );
  }
}

/** Markdown that no other file in the repo names, so nobody finds it. */
function checkOrphans(markdown: Text[], texts: Text[], report: Report): void {
  const named = new Map<string, Set<string>>();
  for (const t of texts)
    for (const m of t.text.matchAll(/[\w.@/-]*?([\w.@-]+\.mdx?)\b/gi)) {
      const name = (m[1] ?? '').toLowerCase();
      if (!named.has(name)) named.set(name, new Set());
      named.get(name)?.add(t.file);
    }
  for (const t of markdown) {
    if (hostLoaded(t.file) || isHistoryOrTest(t.file)) continue;
    const by = named.get(basename(t.file).toLowerCase()) ?? new Set();
    if ([...by].some((file) => file !== t.file)) continue;
    report.add(
      'DEAD_ORPHAN',
      t.file,
      undefined,
      'No other file in the repo links to or names this one.',
      'Link it from where readers start (the "Read this when" table or the skill that reads it), or remove it.',
    );
  }
}

const AGENTS_LINES = 200;
const AGENTS_BYTES = 32 * 1024;
const DOC_LINES = 500;

function checkBudgets(markdown: Text[], kind: Kind, report: Report): void {
  for (const t of markdown) {
    if (isHistoryOrTest(t.file)) continue;
    const lines = t.text.split('\n').length;
    if (basename(t.file) === 'AGENTS.md') {
      if (lines > AGENTS_LINES || Buffer.byteLength(t.text) > AGENTS_BYTES)
        report.add(
          'AGENTS_BUDGET',
          t.file,
          undefined,
          `AGENTS.md is ${lines} lines and ${Math.ceil(Buffer.byteLength(t.text) / 1024)} KiB; it loads on every task, and Codex stops reading at 32 KiB.`,
          `Keep it under ${AGENTS_LINES} lines: move detail into the other files of the doc set and link it from "Read this when".`,
        );
    } else if (kind !== 'data' && lines > DOC_LINES)
      report.add(
        'BLOAT_LINES',
        t.file,
        undefined,
        `${lines} lines, past the ${DOC_LINES}-line budget for a doc.`,
        'Split it by what readers come for, or cut what the code already says.',
      );
  }
}

/** The files agent hosts load by name as instructions: Codex, Claude Code and Gemini CLI. */
const INSTRUCTIONS = /(^|\/)(AGENTS|CLAUDE|GEMINI)\.md$/;
/** Test fixtures and the templates, examples and starters a repo ships for other repos to copy. */
const SHIPPED_OR_FIXTURE =
  /(^|\/)(tests?|__tests__|e2e|fixtures?|templates?|examples?|starters?)\//;

/**
 * An instruction file anywhere but the root. A host loads it by its name whenever it works in that
 * folder, so an archived or copied one reads as live instructions there. Test fixtures and the
 * templates a repo ships are other repos' files; a repo that means one lists it under keep.
 */
function checkNestedInstructions(files: string[], report: Report): void {
  for (const file of files) {
    if (!file.includes('/') || !INSTRUCTIONS.test(file) || SHIPPED_OR_FIXTURE.test(file)) continue;
    const folder = file.slice(0, file.lastIndexOf('/'));
    report.add(
      'AGENTS_NESTED',
      file,
      undefined,
      `${file} is an instruction file below the root, which agent hosts load as live instructions whenever they work in ${folder}/.`,
      `Move what still holds into the root AGENTS.md and delete it, or rename an archived copy (such as ${basename(file, '.md')}-archived.md); list it under keep when ${folder}/ needs its own instructions.`,
    );
  }
}

/** A merge method written out: squash merges, squash-only. */
const GATE_METHOD = /\bsquash(?:[- ]merg(?:e|es|ed|ing)\b|[- ]only\b)|\bmerges? (?:are|is) squash/i;
/** When a check counts: passing on the latest, exact or current commit or head. */
const GATE_HEAD =
  /\bpass(?:es|ed)?\b[^.;]{0,40}\bon the\b[^.;]{0,40}\b(?:latest|exact|current|reviewed)\b[^.;]{0,30}\b(?:commit|head)\b/i;
/** The states that aren't passes, two or more of them. */
const GATE_STATES = /\b(?:queued|missing|skipped|cancell?ed|stale)\b/gi;
const NOT_PASS = /\b(?:not|never|isn't|aren't|don't|do not)\b[^.]{0,40}\bpass/i;

/**
 * Paragraphs, list items and table rows of a Markdown file outside code, each joined onto one line
 * with the line it starts on.
 */
function units(text: string): { line: number; text: string }[] {
  const out: { line: number; text: string }[] = [];
  let fenced = false;
  let unit: { line: number; text: string } | null = null;
  text.split('\n').forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) {
      fenced = !fenced;
      unit = null;
      return;
    }
    if (fenced || line.trim() === '' || /^\s*(#|\||<!--)/.test(line)) {
      if (/^\s*\|/.test(line) && !fenced) out.push({ line: i + 1, text: line });
      unit = null;
      return;
    }
    if (unit && !/^\s*([-*+]|\d+\.)\s/.test(line)) unit.text += ` ${line.trim()}`;
    else {
      unit = { line: i + 1, text: line.trim() };
      out.push(unit);
    }
  });
  return out;
}

/**
 * An instruction file that restates the merge rule: the merge method, when a check counts as
 * passed, or which states aren't passes. The Solo settings and the house-rules pack own those, so
 * the copy goes stale when they change; a pointer to the settings file says none of them.
 */
function checkGateCopies(markdown: Text[], report: Report): void {
  if (current().workflow !== 'solo') return;
  for (const t of markdown) {
    if (!INSTRUCTIONS.test(t.file) || isHistoryOrTest(t.file) || SHIPPED_OR_FIXTURE.test(t.file))
      continue;
    for (const u of units(t.text)) {
      const states = new Set(
        [...u.text.matchAll(GATE_STATES)].map((m) =>
          m[0].toLowerCase().replace('cancelled', 'canceled'),
        ),
      );
      const said = GATE_METHOD.test(u.text)
        ? 'the merge method'
        : GATE_HEAD.test(u.text) && /\b(check|gate|merg)/i.test(u.text)
          ? 'when a check counts as passed'
          : states.size >= 2 && NOT_PASS.test(u.text)
            ? "which check states aren't passes"
            : null;
      if (!said) continue;
      report.add(
        'AGENTS_GATE_COPY',
        t.file,
        u.line,
        `Restates ${said}, which the Solo settings and the house-rules pack's merge-gate rule own, so this copy goes stale when they change.`,
        `Point to ${SOLO_FILE} as the merge gate instead, and keep only what is this repo's own.`,
      );
    }
  }
}

const SMALL_REF = 30;

/**
 * A short reference file only one skill reads is cheaper inside that skill's SKILL.md. One that a
 * test, script, server file or another skill reads by its path stays a file: folding it in would
 * break that reader.
 */
function checkSmallRefs(markdown: Text[], texts: Text[], report: Report): void {
  const skills = markdown.filter((t) => /^plugins\/[^/]+\/skills\/[^/]+\/SKILL\.md$/.test(t.file));
  for (const t of markdown) {
    const m = /^(plugins\/[^/]+\/skills\/[^/]+)\/(.+\.md)$/.exec(t.file);
    if (!m?.[1] || basename(t.file) === 'SKILL.md') continue;
    if (t.text.split('\n').filter((l) => l.trim()).length >= SMALL_REF) continue;
    const name = basename(t.file);
    const readers = skills.filter(
      (s) => s.file.startsWith(`${m[1]}/`) || s.text.includes(name),
    ).length;
    // The path from the plugin root, such as skills/demo/references/tips.md, as code names it.
    const fromPlugin = t.file.split('/').slice(2).join('/');
    const readOutside = texts.some(
      (o) =>
        !o.file.startsWith(`${m[1]}/`) &&
        basename(o.file) !== 'CHANGELOG.md' &&
        o.text.includes(fromPlugin),
    );
    if (readers <= 1 && !readOutside)
      report.add(
        'BLOAT_SMALL_REF',
        t.file,
        undefined,
        `Under ${SMALL_REF} lines and read by one skill, so it costs an extra read for little.`,
        'Fold it into that SKILL.md.',
      );
  }
}

/**
 * Root files every plugin repo keeps whatever reads them: the bundled server and its notices, the icon,
 * and the guides and kit sidecut-sync shares across plugins.
 */
const ROOT_KEPT = new Set([
  'scripts/server.mjs',
  'scripts/THIRD_PARTY_LICENSES.txt',
  'assets/icon.png',
  'references/user-input.md',
  'references/visual-reports.md',
  'assets/visual-report',
]);

/**
 * A guide, kit or helper at the plugin root that only one skill reads belongs in that skill's
 * folder, where the reader finds it with the skill. One that a hook, the server, a script, a test,
 * another root file or a second skill reads stays: moving it would break that reader. A guide sitting
 * next to the skill that alone reads it is what the layout means by `references/` for shared guides.
 */
function checkRootOneSkill(files: string[], texts: Text[], report: Report): void {
  const units = new Map<string, string>();
  for (const file of files) {
    const m = /^(plugins\/[^/]+)\/(references\/[^/]+|scripts\/[^/]+|assets\/[^/]+)/.exec(file);
    if (!m?.[1] || !m[2] || ROOT_KEPT.has(m[2])) continue;
    units.set(`${m[1]}/${m[2]}`, m[2]);
  }
  // Resolve links from their own file. A sibling guide can be a reader even
  // when it only uses the basename, as in [Tools](tools.md#cli).
  const mentions = new Map<string, string>();
  const targets = new Map<string, Set<string>>();
  for (const { file, text } of texts) {
    if (!file.endsWith('.md')) continue;
    const paths = new Set<string>();
    const doc = parseMarkdown(file, text);
    const body = doc.lines.filter((_, i) => !doc.inCode[i]).join('\n');
    const destination = /\]\(\s*<?([^\s)#?>]+)(?:[?#][^\s)>]*)?>?(?:\s+"[^"]*")?\s*\)/g;
    mentions.set(file, body.replace(destination, ']'));
    for (const m of prose(body).matchAll(destination)) {
      const path = m[1];
      if (!path || /^(?:[a-z]+:|\/)/i.test(path)) continue;
      try {
        paths.add(posix.join(posix.dirname(file), decodeURIComponent(path)));
      } catch {
        /* malformed link */
      }
    }
    targets.set(file, paths);
  }
  for (const [unit, fromPlugin] of units) {
    const plugin = unit.slice(0, unit.length - fromPlugin.length - 1);
    const skills = new Set<string>();
    let outside = false;
    for (const t of texts) {
      if (t.file.startsWith(`${unit}/`) || t.file === unit) continue;
      if (basename(t.file) === 'CHANGELOG.md' || /(^|\/)README\.md$/.test(t.file)) continue;
      if (t.file.startsWith('docs/')) continue;
      if (
        !(
          (mentions.get(t.file) ?? t.text).includes(fromPlugin) ||
          [...(targets.get(t.file) ?? [])].some(
            (path) => path === unit || path.startsWith(unit + '/'),
          )
        )
      )
        continue;
      const skill = new RegExp(`^${escapeRegExp(plugin)}/skills/([^/]+)/`).exec(t.file)?.[1];
      if (skill) skills.add(skill);
      else outside = true;
    }
    if (skills.size === 1 && !outside) {
      const [skill] = [...skills];
      report.add(
        'ROOT_ONE_SKILL',
        unit,
        undefined,
        `Only ${skill} reads ${fromPlugin}, and nothing else in the plugin does.`,
        `Move it into skills/${skill}/ (references/, assets/ or scripts/) and point to it from there, or list it under keep if more readers are coming.`,
      );
    }
  }
}

/** The repo's generated files, from Solo's protected_paths. */
export function generatedFiles(root: string): Set<string> {
  const file = soloSettings(root);
  if (!file) return new Set();
  const value = readToml(readFileSync(join(root, file), 'utf8'))['']?.protected_paths;
  return new Set(Array.isArray(value) ? value : []);
}

/** The same Markdown in two places, with nothing keeping the copies the same. */
function checkDuplicates(root: string, markdown: Text[], report: Report): void {
  const generated = generatedFiles(root);
  const byText = new Map<string, string[]>();
  for (const t of markdown) {
    if (isHistoryOrTest(t.file) || t.text.split('\n').filter((l) => l.trim()).length < 10) continue;
    // Sync writes these into every plugin that carries them, so their copies are kept the same.
    if (
      /^plugins\/[^/]+\/server\/data\/(user-input\.md|visual-reports\.md|visual-report-build\.md)$/.test(
        t.file,
      )
    )
      continue;
    byText.set(t.text, [...(byText.get(t.text) ?? []), t.file]);
  }
  for (const group of byText.values()) {
    const loose = group.filter((file) => !generated.has(file));
    // The root README, LICENSE and CHANGELOG and the plugin's copies are checked as REPO_COPY.
    const [a, b] = group;
    const pair =
      group.length === 2 &&
      a !== undefined &&
      b !== undefined &&
      [a, b].some((f) => !f.includes('/')) &&
      [a, b].some((f) => new RegExp(`^plugins/[^/]+/${escapeRegExp(basename(a))}$`).test(f));
    if (group.length < 2 || loose.length < 2 || pair) continue;
    const [first, ...rest] = loose;
    report.add(
      'COPY_DUPLICATE',
      first ?? '',
      undefined,
      `${[first, ...rest].join(' and ')} are the same text, and nothing keeps them the same.`,
      'Keep one and link to it, or generate the others in the build and list them under protected_paths.',
    );
  }
}

function checkCopy(texts: Text[], kind: Kind, report: Report): void {
  for (const t of texts) {
    if (isHistoryOrTest(t.file) || !PROSE.test(t.file)) continue;
    const isPublic = isPublicCopy(t.file, kind);
    const doc = MARKDOWN.test(t.file) ? parseMarkdown(t.file, t.text) : null;
    t.text.split('\n').forEach((line, i) => {
      if (doc?.inCode[i]) return;
      const words = doc ? prose(line) : line;
      if (isPublic && OWNER_DESCRIBED.test(words))
        report.add(
          'COPY_OWNER',
          t.file,
          i + 1,
          'Public copy describes the person behind the work.',
          'Say what the product does; anything about its maker comes from their own words.',
        );
      // A phrase in quotes is being talked about, not used.
      const weak = MARKDOWN.test(t.file)
        ? WEAK_COPY.exec(words.replace(/"[^"]*"|“[^”]*”/g, ''))
        : null;
      if (weak)
        report.add(
          'COPY_WEAK',
          t.file,
          i + 1,
          `"${weak[1]}" is a stock phrase or a hedge.`,
          'Say the specific thing it stands for, or cut it.',
        );
    });
  }
}

function isPublicRepository(root: string): boolean {
  const check = join(root, '.github', 'workflows', 'check.yml');
  const hostedOnly = existsSync(check) && isHostedOnly(readFileSync(check, 'utf8'));
  const s = current();
  return s.workflow === 'solo' ? hostedOnly : !s.marketplace || hostedOnly;
}

function isShippedOrPublic(file: string, kind: Kind, isPublicRepo: boolean): boolean {
  if (isPublicRepo) return true;
  if (file.startsWith('plugins/')) return true;
  if (kind === 'site')
    return (
      /^(?:web\/)?(?:src|content|public|pages|app)\//.test(file) ||
      /^(?:web\/)?index\.html$/.test(file) ||
      /(^|\/)README[^/]*\.mdx?$/i.test(file)
    );
  if (kind === 'app') return /^(?:web\/)?(?:src|content|public|pages|app)\//.test(file);
  return false;
}

function isSidecutProfileFile(file: string): boolean {
  return (
    file === 'src/server/sidecut-profile.ts' ||
    file === 'plugins/sidecut-agentskills/assets/profiles/sidecut.md' ||
    file.startsWith('plugins/sidecut-agentskills/assets/templates/ci/sidecut/') ||
    file.startsWith('plugins/sidecut-agentskills/assets/templates/solo/')
  );
}

function isGeneratedBundleOrLock(file: string, generated: Set<string>): boolean {
  return (
    generated.has(file) ||
    file === 'package-lock.json' ||
    /^plugins\/[^/]+\/server\/(?:index\.mjs|THIRD_PARTY_LICENSES\.txt)$/.test(file) ||
    /^plugins\/[^/]+\/scripts\/(?:server\.mjs|THIRD_PARTY_LICENSES\.txt)$/.test(file) ||
    /^plugins\/[^/]+\/codex\/agents\//.test(file)
  );
}

const PLACEHOLDER_HOME_USERS = new Set([
  'you',
  'user',
  'username',
  'name',
  'me',
  'example',
  'alice',
  'myuser',
]);

const HOME_PATH_PATTERNS: { re: RegExp; kind: 'mac' | 'linux' | 'win' | 'tilde' }[] = [
  {
    kind: 'mac',
    re: /(?:^|[\s"'`(=:,]|file:\/\/)(\/Users\/([^/\s"'`),;:]+))(?=\/|[\s"'`),;:]|$)/g,
  },
  {
    kind: 'tilde',
    re: /(?:^|[\s"'`(=:,])(~\/(?:Developer|Desktop|Documents|Downloads)\/([^\s"'`),;]+))/g,
  },
  {
    kind: 'linux',
    re: /(?:^|[\s"'`(=:,]|file:\/\/)(\/home\/([a-z][a-z0-9._-]*)\/[^\s"'`),;]*)/g,
  },
  {
    kind: 'win',
    re: /(?:^|[\s"'`(=:,])([A-Za-z]:\\{1,2}Users\\{1,2}([^\\\s"'`),;]+)\\{1,2}[^\s"'`),;]*)/g,
  },
];

const LOCAL_HOST_PATTERNS = [
  /(?:^|[\s"'`(=:@/])([a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9-]+)*\.(?:ts\.net|home\.arpa))(?![.\w-])/gi,
  /(?:https?:\/\/|wss?:\/\/|ssh:\/\/|(?<![\w-])[\w-]+@)([a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9-]+)*\.local)(?=[:/\s"'`),;]|$)/gi,
  /(?<![.\w-])([a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9-]+)*\.local)(?=:\d+\b)/gi,
  /(?<![.\w-])((?!solo-workflow\.local\b|docker-compose\.local\b)[a-z0-9]+(?:-[a-z0-9]+)+\.local)(?![.\w-])/gi,
];
const EXAMPLE_HOST =
  /(?:\.(?:example|invalid|test)|(?:^|\.)(?:tail(?:0000|1234|xxxx)|example)\.(?:ts\.net|home\.arpa|local))$/i;
const REAL_TEST_FILE =
  /(?:^|\/)(?:tests?|__tests__|e2e)\/|^fixtures\/|\.(?:test|spec)\.[cm]?[jt]sx?$/i;
const HISTORY_DIR = /^(?:docs\/)?(?:archive|records|[\w-]*history)\//i;

const PRIVATE_SITE_PATTERNS = [
  ...SIDECUT_PRIVATE_SITE_PATTERNS,
  /https?:\/\/lovable\.dev\/projects\/[^\s"'`),;]+/gi,
  /https?:\/\/[a-z0-9-]+-[a-z0-9]{9}-[a-z0-9-]+\.vercel\.app\b[^\s"'`),;]*/gi,
  /https?:\/\/[a-z0-9.-]+\.internal\b[^\s"'`),;]*/gi,
  /https?:\/\/(?:10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+)(?::\d+)?[^\s"'`),;]*/g,
];

function effectiveRepoName(root: string): string {
  if (repoOwner(root)) return repoName(root);
  const pluginsDir = join(root, 'plugins');
  if (existsSync(pluginsDir)) {
    const ids = readdirSync(pluginsDir).filter((n) => n !== '.DS_Store');
    if (ids.length === 1 && ids[0]) {
      try {
        const manifest = JSON.parse(
          readFileSync(join(pluginsDir, ids[0], '.claude-plugin', 'plugin.json'), 'utf8'),
        ) as { repository?: unknown };
        const fromManifest = /\/([\w.-]+?)(?:\.git)?$/.exec(String(manifest.repository ?? ''))?.[1];
        if (fromManifest) return fromManifest;
      } catch {}
    }
  }
  return repoName(root);
}

function runnerHostnames(fleet: Fleet | null): { owner: string; names: string[] } {
  const owner = fleet?.owners.get('runners');
  if (!fleet || !owner || owner.repo === '*') return { owner: '', names: [] };
  const text = fleet.read(owner.repo, owner.path);
  if (!text) return { owner: owner.repo, names: [] };
  try {
    const data = JSON.parse(text) as {
      host_runners?: { names?: unknown[] };
      windows_runner?: { names?: unknown[]; light_runners?: unknown[] };
      repo_runners?: { name?: unknown }[];
    };
    const raw = [
      ...(data.host_runners?.names ?? []),
      ...(data.windows_runner?.names ?? []),
      ...(data.windows_runner?.light_runners ?? []),
      ...(data.repo_runners ?? []).map((r) => r.name),
    ];
    return {
      owner: owner.repo,
      names: [...new Set(raw.filter((v): v is string => typeof v === 'string' && v.length > 0))],
    };
  } catch {
    return { owner: owner.repo, names: [] };
  }
}

function isAllowedHomePath(
  hit: string,
  segment: string,
  pathKind: 'mac' | 'linux' | 'win' | 'tilde',
  repoKind: Kind,
): boolean {
  if (segment.startsWith('<')) return true;
  if (pathKind === 'tilde') return false;
  const lower = segment.toLowerCase();
  if (PLACEHOLDER_HOME_USERS.has(lower)) return true;
  if (pathKind === 'mac') return lower === 'shared' || lower === 'runner';
  if (pathKind === 'linux')
    return lower === 'runner' || (repoKind === 'ops' && /^\/home\/ci-(?:admin|runner)\//.test(hit));
  return lower === 'public' || lower === 'default';
}

function checkLeaks(
  root: string,
  kind: Kind,
  texts: Text[],
  fleet: Fleet | null,
  report: Report,
): void {
  const generated = generatedFiles(root);
  const isPublicRepo = isPublicRepository(root);
  const me = effectiveRepoName(root);
  const runners = runnerHostnames(fleet);
  const checkRunnerHosts = kind !== 'ops' && me !== runners.owner;
  const fleetRunnerRe =
    checkRunnerHosts && runners.names.length > 0
      ? new RegExp(`\\b(${runners.names.map(escapeRegExp).join('|')})\\b`, 'g')
      : null;

  for (const t of texts) {
    if (
      REAL_TEST_FILE.test(t.file) ||
      (!t.file.startsWith('plugins/') && HISTORY_DIR.test(t.file)) ||
      isGeneratedBundleOrLock(t.file, generated)
    )
      continue;
    const profileFile = isSidecutProfileFile(t.file);
    const shippedOrPublic = isShippedOrPublic(t.file, kind, isPublicRepo);
    const meLower = me.toLowerCase();
    const packs = SOLO_SETTINGS_FILE.test(t.file) ? packsLines(t.text) : new Set<number>();

    t.text.split('\n').forEach((line, i) => {
      if ((shippedOrPublic || kind === 'data') && !profileFile) {
        for (const { re, kind: pathKind } of HOME_PATH_PATTERNS) {
          re.lastIndex = 0;
          for (const m of line.matchAll(re)) {
            const hit = m[1] ?? m[0];
            const segment = m[2] ?? '';
            if (isAllowedHomePath(hit, segment, pathKind, kind)) continue;
            report.add(
              'LEAK_PATH',
              t.file,
              i + 1,
              `Hard-coded home-directory path "${hit}" only works on one machine.`,
              'Use a relative path, environment variable or placeholder instead.',
            );
            break;
          }
        }
      }

      const hostPatterns = [
        ...LOCAL_HOST_PATTERNS,
        ...(checkRunnerHosts && !profileFile ? SIDECUT_RUNNER_HOST_PATTERNS : []),
        ...(fleetRunnerRe && !profileFile ? [fleetRunnerRe] : []),
      ];
      for (const re of hostPatterns) {
        re.lastIndex = 0;
        let blocked = false;
        for (const m of line.matchAll(re)) {
          const host = m[1] ?? m[0];
          if (/\.orb\.local$/i.test(host) || EXAMPLE_HOST.test(host)) continue;
          report.add(
            'LEAK_HOSTNAME',
            t.file,
            i + 1,
            `Names local machine or runner hostname "${host}".`,
            'Remove the machine or runner hostname from committed files.',
          );
          blocked = true;
          break;
        }
        if (blocked) break;
      }

      if (!shippedOrPublic || profileFile) return;
      SIDECUT_PRIVATE_GITHUB_LINK.lastIndex = 0;
      for (const m of line.matchAll(SIDECUT_PRIVATE_GITHUB_LINK)) {
        const repo = (m[2] ?? '')
          .replace(/[.,;:!?]+$/, '')
          .replace(/\.git$/i, '')
          .replace(/[.,;:!?]+$/, '');
        const lowerRepo = repo.toLowerCase();
        if (!lowerRepo || PUBLIC_SIDECUT_REPOS.has(lowerRepo)) continue;
        // The house-rules pin SOLO_PACKS asks for names Home's repo as a `source` in a `[[packs]]`
        // table; a public repo committing it gets SOLO_PACKS_PUBLIC instead.
        if (lowerRepo === HOUSE_RULES.repo && HOUSE_RULES_SOURCE.test(line) && packs.has(i))
          continue;
        if (isPublicRepo && lowerRepo === meLower) continue;
        if (!isPublicRepo && kind !== 'site' && lowerRepo === meLower) continue;
        report.add(
          'LEAK_LINK',
          t.file,
          i + 1,
          `Links to private repository "${m[1]}/${repo}" in a file that ships or is public.`,
          'Link only to public repositories or move the reference to internal docs.',
        );
        break;
      }
      for (const re of PRIVATE_SITE_PATTERNS) {
        re.lastIndex = 0;
        const m = re.exec(line);
        if (m) {
          report.add(
            'LEAK_LINK',
            t.file,
            i + 1,
            `Links to private or internal site "${m[0]}" in a file that ships or is public.`,
            'Use a public URL or move the link to internal docs.',
          );
          break;
        }
      }
    });
  }
}

type Detector = {
  fact: string;
  owner: string;
  path: string;
  find: (line: string) => string | null;
};

/** Names a repo goes by in prose: its own name, and its display name with and without the brand. */
function namesOf(repo: string, prefix: string): string[] {
  const short = prefix && repo.startsWith(prefix) ? repo.slice(prefix.length) : repo;
  const title = short
    .split('-')
    .map((w) => (w.length <= 2 ? w.toUpperCase() : `${w[0]?.toUpperCase()}${w.slice(1)}`))
    .join(' ');
  const brand = current().brand;
  return [...new Set([repo, title, brand ? `${brand} ${title}` : title])].filter(
    (n) => n.length > 3,
  );
}

/** The JSON string values under runner-label keys. */
function labelsIn(value: unknown, key = ''): string[] {
  if (typeof value === 'string')
    return /^(label|light_label|labels|name|names)$/.test(key) && /^[a-z][\w]*-[\w-]+$/.test(value)
      ? [value]
      : [];
  if (Array.isArray(value)) return value.flatMap((v) => labelsIn(v, key));
  if (value && typeof value === 'object')
    return Object.entries(value).flatMap(([k, v]) => labelsIn(v, k));
  return [];
}

/** One finder per owned fact the fleet's map lists that this checker knows how to spot. */
function detectors(root: string, fleet: Fleet, me: string, report: Report): Detector[] {
  const found: Detector[] = [];
  const unread: string[] = [];
  const source = (fact: string) => {
    const owner = fleet.owners.get(fact);
    if (!owner) return null;
    const text = owner.repo === '*' ? null : fleet.read(owner.repo, owner.path);
    return { ...owner, text };
  };
  const missing = (fact: { repo: string } | null) =>
    fact !== null && fact.repo !== '*' && fact.repo !== me;
  const runners = source('runners');
  if (runners && missing(runners) && runners.text === null)
    unread.push(`runners (no ${runners.repo} checkout)`);
  if (runners?.text && runners.repo !== me) {
    let labels: string[] = [];
    try {
      labels = [...new Set(labelsIn(JSON.parse(runners.text)))];
    } catch {
      unread.push('runners (its file is not JSON)');
    }
    // A label is written as one: in code, in a label list or after runs-on. The same word in a
    // path or a product name is something else.
    const names = labels.map(escapeRegExp).join('|');
    // A label list has commas, like `[self-hosted, Linux, X64, my-label]`; link text doesn't.
    const inList = labels.length
      ? new RegExp(
          `\\[[^\\]\\n]*,[^\\]\\n]*(?<![\\w.-])(${names})(?![\\w.-])[^\\[\\n]*\\](?!\\()|\\[[^\\]\\n]*(?<![\\w.-])(${names})(?![\\w.-])[^\\[\\n]*,[^\\[\\n]*\\](?!\\()`,
        )
      : null;
    const inCode = labels.length ? new RegExp(`\`(${names})\``) : null;
    const runsOn = labels.length ? new RegExp(`runs-on:\\s*(${names})\\b`) : null;
    found.push({
      fact: 'runners',
      owner: runners.repo,
      path: runners.path,
      find: (line) => {
        // The same word as a plugin or repo name isn't a label, so code needs runner words around it.
        const m =
          inList?.exec(line) ??
          runsOn?.exec(line) ??
          (/\brunners?\b|\blabels?\b|self-hosted|\blanes?\b/i.test(line)
            ? inCode?.exec(line)
            : null);
        return m ? `the runner label "${m[1] ?? m[2]}"` : null;
      },
    });
  }
  const ports = source('ports');
  if (ports && missing(ports) && ports.text === null)
    unread.push(`ports (no ${ports.repo} checkout)`);
  if (ports?.text && ports.repo !== me) {
    const holder = new Map<number, string>();
    for (const [repo, values] of Object.entries(readToml(ports.text)))
      for (const port of Object.values(values))
        if (typeof port === 'number') holder.set(port, repo);
    found.push({
      fact: 'ports',
      owner: ports.repo,
      path: ports.path,
      find: (line) => {
        for (const m of line.matchAll(
          /\b(?:localhost|127\.0\.0\.1|0\.0\.0\.0):(\d{2,5})\b|\bports? (\d{4,5})\b/gi,
        )) {
          const port = Number(m[1] ?? m[2]);
          const of = holder.get(port);
          // A repo may say its own port: it owns its active default.
          if (of && of !== me) return `port ${port}, reserved for ${of}`;
        }
        return null;
      },
    });
  }
  // Versions of the fleet's plugins and CI actions, written out where they go stale.
  const versioned = new Map<string, { fact: string; owner: string; path: string }>();
  const pins = source('plugin-pins');
  if (pins?.text && pins.repo !== me) {
    try {
      for (const [plugin, entry] of Object.entries(
        JSON.parse(pins.text) as Record<string, { repo?: string }>,
      )) {
        const repo = entry.repo?.split('/')[1] ?? plugin;
        if (repo === me) continue;
        for (const name of [plugin, repo])
          versioned.set(name, { fact: 'plugin-pins', owner: pins.repo, path: pins.path });
      }
    } catch {
      unread.push('plugin-pins (its file is not JSON)');
    }
  } else if (pins && missing(pins)) {
    // With no checkout of the pins' repo, as in CI, the repo index still names every plugin repo.
    const plugins = [...fleet.kinds].filter(([repo, kind]) => kind === 'plugin' && repo !== me);
    if (plugins.length === 0) unread.push(`plugin-pins (no ${pins.repo} checkout)`);
    else
      report.notes.push(
        `Plugin versions checked against the repo index only: no ${pins.repo} checkout, so a plugin the index doesn't name isn't checked.`,
      );
    for (const [repo] of plugins)
      versioned.set(repo, { fact: 'plugin-pins', owner: pins.repo, path: pins.path });
  }
  // Only the owner's name is needed to spot its version, so no checkout of it is.
  const actions = source('ci-actions');
  if (actions && actions.repo !== me && actions.repo !== '*')
    versioned.set(actions.repo, { fact: 'ci-actions', owner: actions.repo, path: actions.path });
  const prefix = current().prefix;
  for (const [repo, where] of versioned) {
    const names = namesOf(repo, prefix).map(escapeRegExp).join('|');
    const re = new RegExp(`(?<![\\w-])(${names})(?:@| v| version |#v| )v?(\\d+\\.\\d+\\.\\d+)\\b`);
    found.push({
      ...where,
      find: (line) => {
        const m = re.exec(line);
        return m ? `${m[1]} ${m[2]}` : null;
      },
    });
  }
  // Each repo owns its own merge gate; its docs point to the settings file instead of listing it.
  const gate = fleet.owners.get('merge-gate');
  // The merge gate is in whichever settings file the repo keeps, read in the workflow's own order,
  // whatever owners.toml names.
  const kept = soloSettings(root);
  const settings = join(root, kept ?? gate?.path ?? SOLO_FILE);
  if (gate?.repo === '*' && kept && existsSync(settings)) {
    const value = readToml(readFileSync(settings, 'utf8'))['']?.required_checks;
    const checks = Array.isArray(value) ? value : [];
    const names = new RegExp(`\`(${checks.map(escapeRegExp).join('|')})\``, 'g');
    found.push({
      fact: 'merge-gate',
      owner: me,
      path: kept,
      find: (line) => {
        if (!checks.length || !/merge gate|required[ _]checks?/i.test(line)) return null;
        // Listing the gate's checks copies it; naming one in a rule about the gate doesn't.
        const listed = [...new Set([...line.matchAll(names)].map((m) => m[1]))];
        return listed.length >= 2
          ? `the required checks ${listed.map((c) => `\`${c}\``).join(', ')}`
          : null;
      },
    });
  }
  if (unread.length) report.notes.push(`Owned facts not checked: ${unread.join(', ')}.`);
  return found;
}

/** Facts another file owns, written out in this repo's docs where they drift from the source. */
function checkOwnedFacts(
  root: string,
  markdown: Text[],
  texts: Text[],
  fleet: Fleet | null,
  report: Report,
): void {
  if (current().workflow !== 'solo') return;
  if (!fleet) {
    report.notes.push(
      "Owned facts and the repo index not checked: the fleet's data checkout isn't beside this repo (set SIDECUT_HOME to it).",
    );
    return;
  }
  const me = repoName(root);
  const finders = detectors(root, fleet, me, report);
  for (const t of markdown) {
    if (isHistoryOrTest(t.file)) continue;
    t.text.split('\n').forEach((line, i) => {
      for (const d of finders) {
        if (d.owner === me && t.file === d.path) continue;
        const what = d.find(line);
        if (!what) continue;
        const where = d.owner === me ? d.path : `${d.path} in ${d.owner}`;
        report.add(
          d.fact === 'ports' ? 'OWNED_PORT' : 'OWNED_FACT',
          t.file,
          i + 1,
          `Writes out ${what}, which ${where} owns, so this copy goes stale when it changes.`,
          `Point to ${where} instead of repeating the value.`,
        );
      }
    });
  }
  checkPortsTaken(texts, fleet, me, report);
}

/** A port set in code or config, such as `port: 4100`, `DEV_PORT = 4100` or `--port 4100`. */
const PORT_IN_CODE =
  /\b(?:localhost|127\.0\.0\.1|0\.0\.0\.0):(\d{4,5})\b|(?<![a-z])port(?![a-z])[^\w\n]{0,12}(\d{4,5})\b/gi;

/**
 * Framework and database defaults. A reservation can share one, but code using it usually means
 * the framework or someone else's app, not another of the fleet's services.
 */
const DEFAULT_PORTS = new Set([
  3000, 3001, 4000, 4173, 4200, 4321, 5000, 5173, 5432, 6379, 8000, 8080, 8443, 8888, 9000, 27017,
]);

/**
 * Code or config that listens on, or defaults to, a port another repo reserved. Two of the fleet's
 * services then fight over one address on the same machine, so it blocks, unlike a port in prose.
 */
function checkPortsTaken(texts: Text[], fleet: Fleet, me: string, report: Report): void {
  const owner = fleet.owners.get('ports');
  if (!owner || owner.repo === '*' || owner.repo === me) return;
  const text = fleet.read(owner.repo, owner.path);
  if (text === null) return;
  const holder = new Map<number, string>();
  for (const [repo, values] of Object.entries(readToml(text)))
    for (const port of Object.values(values)) if (typeof port === 'number') holder.set(port, repo);
  const where = `${owner.path} in ${owner.repo}`;
  for (const t of texts) {
    if (MARKDOWN.test(t.file) || PROSE.test(t.file) || isHistoryOrTest(t.file)) continue;
    t.text.split('\n').forEach((line, i) => {
      for (const m of line.matchAll(PORT_IN_CODE)) {
        const port = Number(m[1] ?? m[2]);
        const of = holder.get(port);
        if (!of || of === me || DEFAULT_PORTS.has(port)) continue;
        report.add(
          'PORT_TAKEN',
          t.file,
          i + 1,
          `Uses port ${port}, which ${where} reserves for ${of}, so the two can't run at once.`,
          `Use a port ${where} reserves for ${me}, or reserve a free one there first.`,
        );
        return;
      }
    });
  }
}

/** External links that no longer answer. Uses the network, so it runs on a schedule, not per PR. */
export async function checkExternalLinks(root: string, report: Report): Promise<void> {
  const seen = new Map<string, { file: string; line: number }>();
  const copied = hostCopies(root);
  for (const file of repoFiles(root).filter(
    (f) => MARKDOWN.test(f) && !isHistoryOrTest(f) && !copied(f),
  )) {
    const text = read(root, file);
    if (text === null) continue;
    const doc = parseMarkdown(file, text);
    doc.lines.forEach((line, i) => {
      if (doc.inCode[i]) return;
      for (const m of prose(line).matchAll(/\]\((https?:\/\/[^)\s]+)\)|<(https?:\/\/[^>\s]+)>/g)) {
        const url = (m[1] ?? m[2] ?? '').replace(/#.*$/, '');
        if (!/\/\/(localhost|127\.|0\.0\.0\.0)/.test(url) && !seen.has(url))
          seen.set(url, { file, line: i + 1 });
      }
    });
  }
  const queue = [...seen];
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [url, at] = next;
      let status = 0;
      for (const method of ['HEAD', 'GET']) {
        try {
          const res = await fetch(url, {
            method,
            redirect: 'follow',
            signal: AbortSignal.timeout(15_000),
          });
          status = res.status;
          if (res.ok || ![403, 405, 501].includes(res.status)) break;
        } catch {
          status = 0;
        }
      }
      if (status === 0 || status === 404 || status === 410 || status >= 500)
        report.add(
          'LINK_EXTERNAL',
          at.file,
          at.line,
          `${url} ${status ? `answers ${status}` : "doesn't answer"}.`,
          'Point it at the current page, or remove it.',
        );
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
}
