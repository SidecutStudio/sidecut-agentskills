import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import {
  ANTIGRAVITY_HOOKS,
  ANTIGRAVITY_MANIFEST,
  ANTIGRAVITY_MCP,
  antigravityFiles,
  SKILL_LOG_HOOK,
} from '../../antigravity.ts';
import { pluginStarterEvals } from '../../eval-examples.ts';
import {
  displayNameOf,
  OLD_USER_INPUT_PATH,
  pluginRoot,
  renderFile,
  settingsVars,
  skillPrefixOf,
  userInput,
} from '../../scaffold.ts';
import { repoSettings } from '../../settings.ts';
import { STAMP_FILE } from '../plugin/evals-stamp.ts';
import { LEGACY_DATA, SHARED_HOMES } from '../plugin/layout.ts';

/** Files sidecut-agentskills owns whole in every plugin repo. */
export const OWNED_FILES = [
  'CLAUDE.md',
  'VOICE.md',
  'scripts/eval.mjs',
  'scripts/build-server.ts',
  'scripts/release.ts',
];
/**
 * Files Agentskills shares across plugins, which every plugin carrying them keeps identical to this
 * one's, so a fix to one reaches all: the guides in references/ and the report kit in
 * assets/visual-report/ (SHARED_HOMES says where each lives). Only plugins that already have the file
 * get it, except a companion, which comes with the file it belongs to.
 */
export const SHARED_DATA = ['visual-reports.md', 'visual-report-build.md', 'visual-report.css'];
/** visual-reports.md points at its build guide (2.24.0), so a plugin with the first gets the second. */
const SHARED_COMPANION: Record<string, string> = {
  'visual-report-build.md': 'visual-reports.md',
};
/** A shared file's path in plugin `id`: its 2.27.0 home, or server/data/ while only that copy exists. */
function sharedPath(root: string | null, id: string, name: string): string {
  const now = `plugins/${id}/${SHARED_HOMES[name] ?? `references/${name}`}`;
  const old = `plugins/${id}/${LEGACY_DATA}/${name}`;
  if (!root || existsSync(join(root, now))) return now;
  if (existsSync(join(root, old))) return old;
  // A plugin that hasn't moved yet gets a missing companion beside the guide that links it.
  const legacy =
    existsSync(join(root, `plugins/${id}/${LEGACY_DATA}`)) &&
    !existsSync(join(root, `plugins/${id}/references`));
  return legacy ? old : now;
}
/**
 * A shared file's text as Agentskills ships it. A copy still in server/data/ sits beside its
 * siblings there, so its links and folder name keep their pre-2.27.0 form.
 */
function shareText(name: string, legacy: boolean): string {
  const text = readFileSync(join(pluginRoot, SHARED_HOMES[name] ?? `references/${name}`), 'utf8');
  if (!legacy) return text;
  return text
    .replaceAll('../assets/visual-report/', '')
    .replaceAll('../../references/', '')
    .replaceAll('`assets/visual-report/` folder', '`server/data/` folder');
}
/** Every path a shared file can have, old and new, for sync's uncommitted-changes guard. */
export function pluginSharedFiles(id: string): string[] {
  return SHARED_DATA.flatMap((name) => [
    sharedPath(null, id, name),
    `plugins/${id}/${LEGACY_DATA}/${name}`,
  ]);
}
export function pluginOwnedFile(id: string, root: string | null = null): string {
  return sharedPath(root, id, 'user-input.md');
}
/** The plugin files sync writes beside the guide: the usage log hook and Antigravity's files. */
export function pluginSyncFiles(id: string): string[] {
  return [`hooks/${SKILL_LOG_HOOK}`, ANTIGRAVITY_MANIFEST, ANTIGRAVITY_MCP, ANTIGRAVITY_HOOKS].map(
    (path) => `plugins/${id}/${path}`,
  );
}

/** Files where sidecut-agentskills owns only the marked blocks; the rest belongs to the repo. */
export const BLOCK_FILES = ['.gitignore', 'AGENTS.md', 'SECURITY.md'];
/**
 * The test preload, whose git-env block drops the GIT_* variables a git hook exports. Sync fills in
 * the block only where the file exists, since a new one wouldn't be loaded until a config names it.
 */
export const SETUP_FILE = 'tests/setup.ts';
/** devDependencies sync raises to the template's version, never lowers. */
const SHARED_TOOLS = [
  '@biomejs/biome',
  '@types/node',
  'esbuild',
  'lefthook',
  'smol-toml',
  'typescript',
  'vitest',
];
const CHECKER = 'github:SidecutStudio/sidecut-agentskills#v';
const BIOME_SCHEMA_RE = /^https:\/\/biomejs\.dev\/schemas\/(\d+\.\d+\.\d+)\/schema\.json$/;
const BIOME_SCHEMA_URL_RE = /https:\/\/biomejs\.dev\/schemas\/\d+\.\d+\.\d+\/schema\.json/;
const EXACT_VERSION_RE = /^\d+\.\d+\.\d+$/;

/** Replaces Biome's schema URL version inside `text` while keeping file formatting intact. */
export function replaceBiomeSchema(text: string, version: string): string {
  return text.replace(BIOME_SCHEMA_URL_RE, `https://biomejs.dev/schemas/${version}/schema.json`);
}

/**
 * Returns `biome.json`'s schema version mismatch when `package.json` (or `pkgOverride`) pins an
 * exact `@biomejs/biome` version whose `$schema` differs.
 */
export function biomeSchemaMismatch(
  root: string,
  pkgOverride?: Record<string, unknown>,
): { schema: string; want: string; line: number; next: string } | null {
  const biomePath = join(root, 'biome.json');
  const pkgPath = join(root, 'package.json');
  if (!existsSync(biomePath) || (!pkgOverride && !existsSync(pkgPath))) return null;
  let have: string;
  let biome: Record<string, unknown>;
  let pkg: Record<string, unknown>;
  try {
    have = readFileSync(biomePath, 'utf8');
    biome = JSON.parse(have) as Record<string, unknown>;
    pkg = pkgOverride ?? (JSON.parse(readFileSync(pkgPath, 'utf8')) as Record<string, unknown>);
  } catch {
    return null;
  }
  const deps = {
    ...(pkg.dependencies as Record<string, unknown> | undefined),
    ...(pkg.devDependencies as Record<string, unknown> | undefined),
  };
  const pinned = typeof deps['@biomejs/biome'] === 'string' ? deps['@biomejs/biome'] : '';
  if (!EXACT_VERSION_RE.test(pinned)) return null;
  const schemaUrl = typeof biome.$schema === 'string' ? biome.$schema : '';
  const schemaVer = BIOME_SCHEMA_RE.exec(schemaUrl)?.[1];
  if (!schemaVer || schemaVer === pinned) return null;
  const next = replaceBiomeSchema(have, pinned);
  if (next === have) return null;
  const lineIdx = have.split('\n').findIndex((l) => l.includes('"$schema"'));
  return { schema: schemaVer, want: pinned, line: lineIdx >= 0 ? lineIdx + 1 : 1, next };
}

/**
 * One change sync would make. `next` is the file's new content, or null when sync can't make the
 * change safely and someone has to fix the file by hand first.
 */
export type Change = {
  file: string;
  what: string;
  next: string | null;
  remove?: boolean;
  /** The plugin rule that already reports this difference, so the repo check doesn't say it twice. */
  code?: string;
};

/**
 * `whole` when the repo exists to ship the plugin, so sync owns its repo files too. `beside` when the
 * plugin sits next to other work: sync keeps the plugin's hook, Antigravity files and packaged guide,
 * scripts/eval.mjs once the repo has evals/, the blocks in files that already carry the markers and
 * the checker pin, and leaves the rest of the repo to it.
 */
export type SyncVars = { id: string; repo: string; version: string; scope?: 'whole' | 'beside' };

const MARK = /^(?:<!--|#|\/\/) (?:agentskills|sidecut):(start|end) ([\w-]+)(?: -->)?$/;

type Block = { name: string; start: number; end: number };

/** The marked blocks in `lines`, or a sentence saying why the markers can't be trusted. */
function blocksOf(lines: string[]): Block[] | string {
  const blocks: Block[] = [];
  let open: { name: string; start: number } | null = null;
  for (const [i, line] of lines.entries()) {
    const m = MARK.exec(line);
    if (!m) continue;
    const name = m[2] ?? '';
    if (m[1] === 'start') {
      if (open) return `line ${i + 1} starts block "${name}" inside block "${open.name}"`;
      if (blocks.some((b) => b.name === name)) return `block "${name}" appears twice`;
      open = { name, start: i };
    } else if (!open || open.name !== name)
      return `line ${i + 1} ends block "${name}", which isn't open`;
    else {
      blocks.push({ ...open, end: i });
      open = null;
    }
  }
  return open ? `block "${open.name}" is never ended` : blocks;
}

/** Whether a file carries real block markers, not just prose that mentions them. */
function hasBlocks(text: string): boolean {
  const found = blocksOf(text.replaceAll('\r\n', '\n').split('\n'));
  return typeof found === 'string' || found.length > 0;
}

/** Lines inside ``` fences, which adoption never touches. */
function fenced(lines: string[]): boolean[] {
  let inside = false;
  return lines.map((line) => {
    if (/^\s*```/.test(line)) {
      inside = !inside;
      return true;
    }
    return inside;
  });
}

/**
 * Puts the template's marked blocks into `current`, leaving everything outside them alone, or
 * returns why it can't. A block the file doesn't have yet goes after the line that comes before it
 * in the template; failing that, after a Markdown file's title, or at the top.
 */
export function mergeBlocks(
  current: string,
  template: string,
  file: string,
): { text: string } | { error: string } {
  const crlf = current.includes('\r\n');
  const want = template.split('\n');
  let have = current.replaceAll('\r\n', '\n').split('\n');
  const templateBlocks = blocksOf(want);
  if (typeof templateBlocks === 'string') throw new Error(`Template ${file}: ${templateBlocks}`);
  for (const block of templateBlocks) {
    const found = blocksOf(have);
    if (typeof found === 'string')
      return { error: `The block markers in ${file} are broken: ${found}.` };
    const body = want.slice(block.start, block.end + 1);
    const same = found.find((b) => b.name === block.name);
    if (same) {
      have = [...have.slice(0, same.start), ...body, ...have.slice(same.end + 1)];
      continue;
    }
    const anchor = want
      .slice(0, block.start)
      .reverse()
      .find((line) => line.trim() !== '' && !MARK.test(line));
    let at = anchor === undefined ? -1 : have.indexOf(anchor);
    if (at < 0 && file.endsWith('.md')) at = have.findIndex((line) => line.startsWith('# '));
    // In code, a new block goes after the imports, which have to come first.
    if (at < 0 && /\.[cm]?[jt]s$/.test(file)) at = afterImports(have);
    const head = have.slice(0, at + 1);
    let rest = have.slice(at + 1);
    // Adopting a block replaces the lines it now covers, so the file doesn't say them twice. Fenced
    // examples stay, and so does a .gitignore with negations, where line order changes meaning.
    const covered = new Set(body.filter((line) => line.trim() !== ''));
    const keepAll = file === '.gitignore' && have.some((line) => line.startsWith('!'));
    if (!keepAll) {
      // Fences are read over the whole file, so one that opens above the anchor still counts.
      const code = fenced(have).slice(at + 1);
      rest = rest.filter((line, i) => code[i] || !covered.has(line));
    }
    const spaced = file === '.gitignore' ? body : ['', ...body, ''];
    have = collapse([...head, ...spaced, ...rest]);
  }
  const text = have.join('\n');
  return { text: crlf ? text.replaceAll('\n', '\r\n') : text };
}

/** The index of the last line of a module's top-level imports, or -1 when it has none. */
function afterImports(lines: string[]): number {
  let last = -1;
  for (let i = 0; i < lines.length; i++) {
    // A static import, not a dynamic import( call or import.meta.
    if (!/^import(?=[\s{*'"])/.test(lines[i] ?? '')) continue;
    // An import can span lines until its `from` clause or closing semicolon.
    let j = i;
    while (j < lines.length - 1 && !/\bfrom\s|;\s*$|^import\s+['"]/.test(lines[j] ?? '')) j++;
    last = j;
    i = j;
  }
  return last;
}

/** Whether two JSON texts hold the same value, so formatting alone never counts as a change. */
function sameParsed(a: string, b: string): boolean {
  try {
    return JSON.stringify(JSON.parse(a)) === JSON.stringify(JSON.parse(b));
  } catch {
    return false;
  }
}

function parseVersion(spec: string): number[] | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(spec);
  return m ? m.slice(1).map(Number) : null;
}

/** Drops blank lines at the start and repeated blank lines, keeping one final newline. */
function collapse(lines: string[]): string[] {
  const out = lines.filter((line, i) => line !== '' || (i > 0 && lines[i - 1] !== ''));
  while (out.length > 1 && out.at(-1) === '' && out.at(-2) === '') out.pop();
  return out;
}

/** Whether version `a` is newer than `b`; false when either isn't x.y.z. */
export function newer(a: string, b: string): boolean {
  const x = parseVersion(a);
  const y = parseVersion(b);
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
}

/** Whether the repo uses Bun as its package manager (`bun.lock`, no `package-lock.json`). */
export function usesBun(root: string): boolean {
  return (
    (existsSync(join(root, 'bun.lock')) || existsSync(join(root, 'bun.lockb'))) &&
    !existsSync(join(root, 'package-lock.json'))
  );
}

/** The lockfile name `sidecut-sync` protects against uncommitted edits. */
export function lockfileOf(root: string): string {
  if (!usesBun(root)) return 'package-lock.json';
  return existsSync(join(root, 'bun.lock')) ? 'bun.lock' : 'bun.lockb';
}

/** The install command `sidecut-sync` runs when `package.json` changes. */
export function installCommand(root: string): [string, string[]] {
  return usesBun(root) ? ['bun', ['install']] : ['npm', ['install']];
}

/** The package.json raise. Beside other work the tools are the app's, so only the checker pin moves. */
function planPackage(root: string, vars: SyncVars, pinOnly: boolean): Change | null {
  const path = join(root, 'package.json');
  if (!existsSync(path)) return null;
  const text = readFileSync(path, 'utf8');
  const pkg = JSON.parse(text) as Record<string, unknown>;
  const indent = /^\{\r?\n([ \t]+)"/.exec(text)?.[1] ?? '  ';
  const template = JSON.parse(
    renderFile('repo/package.json.tmpl', {
      id: vars.id,
      version: '0.0.0',
      checkerSource: `${CHECKER}${vars.version}`,
    }),
  ) as { packageManager: string; devDependencies: Record<string, string> };
  const raised: string[] = [];
  const npm = (s: unknown) => String(s ?? '').replace(/^npm@/, '');
  if (!pinOnly && !usesBun(root) && newer(npm(template.packageManager), npm(pkg.packageManager))) {
    pkg.packageManager = template.packageManager;
    raised.push(template.packageManager);
  }
  const dev = (pkg.devDependencies ?? {}) as Record<string, string>;
  for (const name of pinOnly ? [] : SHARED_TOOLS) {
    const want = template.devDependencies[name];
    if (want && dev[name] && newer(want, dev[name])) {
      dev[name] = want;
      raised.push(`${name} ${want}`);
    }
  }
  const pinned = dev['sidecut-agentskills'];
  if (pinned?.startsWith(CHECKER) && newer(vars.version, pinned.slice(CHECKER.length))) {
    dev['sidecut-agentskills'] = `${CHECKER}${vars.version}`;
    raised.push(`sidecut-agentskills v${vars.version}`);
  }
  if (raised.length === 0) return null;
  return {
    file: 'package.json',
    what: `Behind the template: ${raised.join(', ')}.`,
    next: `${JSON.stringify(pkg, null, indent)}\n`,
  };
}

/** Adopt the fixture prompts only where the old two-file starter is intact. */
function planStarterEvals(
  root: string,
  id: string,
  key: string,
  kept: (file: string) => boolean,
): Change[] {
  const evals = join(root, 'evals');
  if (
    existsSync(join(root, STAMP_FILE)) ||
    !lstatSync(evals, { throwIfNoEntry: false })?.isDirectory()
  )
    return [];
  const title = displayNameOf(id);
  // A repo made before 2.25.0 keeps its `<key>-check-status` skill and evals; adopt those in place.
  const legacy = `${key}-check-status`;
  const skill = lstatSync(join(evals, `${legacy}-trigger`), {
    throwIfNoEntry: false,
  })?.isDirectory()
    ? legacy
    : `${key}-status`;
  return [...pluginStarterEvals(id, key, title, skill)].flatMap(([name, next]) => {
    const dir = join(evals, name);
    const graders = join(dir, 'graders');
    const positive = name === `${skill}-trigger`;
    const grader = `graders/${positive ? 'skill-fired' : 'no-skill'}.md`;
    const old = new Map([
      [
        'prompt.md',
        `---\ntags: [${positive ? 'trigger' : 'negative'}]\nruns: 1\nmax_turns: 6\nallowed_tools: [Read, Glob, Grep, Skill]\n---\n${positive ? `Is ${title} working? Check its server.` : 'What is a good name for a pet goldfish?'}\n`,
      ],
      [
        grader,
        `---\ntype: tool_used\ntool: Skill\ninput_match: "${positive ? `${id}:${skill}` : id}"\n${positive ? 'min: 1\narm: with-only' : 'min: 0\nmax: 0\narm: both'}\n---\n`,
      ],
    ]);
    if (
      !lstatSync(dir, { throwIfNoEntry: false })?.isDirectory() ||
      !lstatSync(graders, { throwIfNoEntry: false })?.isDirectory() ||
      readdirSync(dir).length !== 2 ||
      readdirSync(graders).length !== 1
    )
      return [];
    const changes: Change[] = [];
    for (const [path, previous] of old) {
      const target = join(dir, path);
      if (!lstatSync(target, { throwIfNoEntry: false })?.isFile()) return [];
      const have = readFileSync(target, 'utf8');
      const want = next.get(path);
      if (!want || (have !== previous && have !== want)) return [];
      const file = `evals/${name}/${path}`;
      if (have !== want && !kept(file))
        changes.push({
          file,
          what: `The starter eval ${name} has a portable fixture update.`,
          next: want,
        });
    }
    return changes;
  });
}

/**
 * Everything that differs from what sidecut-agentskills owns in the repo at `root`. `kept` says
 * whether sidecut.keep covers a file, or `code` (the plugin rule that reports it), so a kept file is
 * never planned.
 */
export function planSync(
  root: string,
  vars: SyncVars,
  kept: (file: string, code?: string) => boolean = () => false,
): Change[] {
  const changes: Change[] = [];
  const answers = repoSettings(root);
  const settings = settingsVars(vars.id, answers);
  const render = (file: string) =>
    renderFile(`repo/${file}.tmpl`, {
      ...settings,
      id: vars.id,
      repo: vars.repo,
      displayName: displayNameOf(vars.id),
    });
  const guide = pluginOwnedFile(vars.id, root);
  const beside = vars.scope === 'beside';
  if (!beside)
    changes.push(...planStarterEvals(root, vars.id, skillPrefixOf(vars.id, answers), kept));
  // Beside other work, the repo's own CLAUDE.md, VOICE.md and build scripts are its to fork; only
  // the eval script, which runs the plugin's evals, and the packaged guide stay the template's.
  const applies = (file: string) =>
    !beside ||
    (file === guide && existsSync(join(root, file))) ||
    (file === 'scripts/eval.mjs' && existsSync(join(root, 'evals')));
  for (const file of [...OWNED_FILES, guide].filter(applies)) {
    if (kept(file)) continue;
    const want = file === guide ? userInput() : render(file);
    const path = join(root, file);
    const have = existsSync(path) ? readFileSync(path, 'utf8') : null;
    if (have !== want)
      changes.push({
        file,
        what: have === null ? `${file} is missing.` : `${file} differs from the template copy.`,
        next: want,
      });
  }
  for (const name of SHARED_DATA) {
    const file = sharedPath(root, vars.id, name);
    const path = join(root, file);
    const companion = SHARED_COMPANION[name];
    const carried =
      existsSync(path) ||
      (companion !== undefined && existsSync(join(root, sharedPath(root, vars.id, companion))));
    if (kept(file) || !carried) continue;
    const want = shareText(name, file.includes(`/${LEGACY_DATA}/`));
    const have = existsSync(path) ? readFileSync(path, 'utf8') : null;
    if (have !== want)
      changes.push({
        file,
        what: have === null ? `${file} is missing.` : `${file} differs from the shared copy.`,
        next: want,
      });
  }
  // The usage log hook is the template's copy, and Antigravity's files follow from the Claude Code
  // and Codex ones (2.6.0), so a plugin made before either gets them here.
  const hook = `plugins/${vars.id}/hooks/${SKILL_LOG_HOOK}`;
  if (!kept(hook, 'HOOK_SKILL_LOG') && existsSync(join(root, hook))) {
    const want = renderFile(`plugin/hooks/${SKILL_LOG_HOOK}.tmpl`, settings);
    if (readFileSync(join(root, hook), 'utf8') !== want)
      changes.push({
        file: hook,
        what: `${hook} differs from the template copy.`,
        next: want,
        code: 'HOOK_SKILL_LOG',
      });
  }
  for (const { path, text } of antigravityFiles(join(root, 'plugins', vars.id)) ?? []) {
    const file = `plugins/${vars.id}/${path}`;
    const have = existsSync(join(root, file)) ? readFileSync(join(root, file), 'utf8') : null;
    if (text === null) {
      if (have !== null && !kept(file, 'ANTIGRAVITY_UNEXPECTED'))
        changes.push({
          file,
          what: `${file} has nothing to describe.`,
          next: '',
          remove: true,
          code: 'ANTIGRAVITY_UNEXPECTED',
        });
    } else if (have === null) {
      if (!kept(file, 'ANTIGRAVITY_MISSING'))
        changes.push({
          file,
          what: `${file} is missing.`,
          next: text,
          code: 'ANTIGRAVITY_MISSING',
        });
    } else if (!sameParsed(have, text) && !kept(file, 'ANTIGRAVITY_SYNC'))
      changes.push({
        file,
        what: `${file} doesn't match the Claude Code and Codex files.`,
        next: text,
        code: 'ANTIGRAVITY_SYNC',
      });
  }
  // 2.3.0 renamed the guide from owner-input.md: drop the old copy and point the plugin's own text
  // at the new one.
  const oldGuide = `plugins/${vars.id}/${OLD_USER_INPUT_PATH}`;
  const guidePath = guide.slice(`plugins/${vars.id}/`.length);
  for (const file of guideMoveFiles(root, vars.id)) {
    if (kept(file)) continue;
    if (file === oldGuide) {
      changes.push({ file, what: `${file} is now ${guide}.`, next: '', remove: true });
      continue;
    }
    const have = readFileSync(join(root, file), 'utf8');
    changes.push({
      file,
      what: `${file} points at ${OLD_USER_INPUT_PATH}, now ${guidePath}.`,
      next: have.replaceAll(OLD_USER_INPUT_PATH, guidePath),
    });
  }
  for (const file of [...BLOCK_FILES, SETUP_FILE]) {
    if (kept(file)) continue;
    const path = join(root, file);
    if (file === SETUP_FILE && !existsSync(path)) continue;
    if (
      beside &&
      file !== SETUP_FILE &&
      !(existsSync(path) && hasBlocks(readFileSync(path, 'utf8')))
    )
      continue;
    const template = render(file);
    if (!existsSync(path)) {
      changes.push({ file, what: `${file} is missing.`, next: template });
      continue;
    }
    const have = readFileSync(path, 'utf8');
    const merged = mergeBlocks(have, template, file);
    if ('error' in merged)
      changes.push({ file, what: `${merged.error} Fix them by hand.`, next: null });
    else if (merged.text !== have)
      changes.push({
        file,
        what: `The template blocks in ${file} are out of date.`,
        next: merged.text,
      });
  }
  let pkgOverride: Record<string, unknown> | undefined;
  if (!kept('package.json')) {
    const pkg = planPackage(root, vars, beside);
    if (pkg) {
      changes.push(pkg);
      if (pkg.next) {
        try {
          pkgOverride = JSON.parse(pkg.next) as Record<string, unknown>;
        } catch {
          pkgOverride = undefined;
        }
      }
    }
  }
  if (!kept('biome.json', 'BIOME_SCHEMA')) {
    const biome = biomeSchemaMismatch(root, pkgOverride);
    if (biome)
      changes.push({
        file: 'biome.json',
        what: `biome.json schema ${biome.schema} differs from @biomejs/biome ${biome.want}.`,
        next: biome.next,
        code: 'BIOME_SCHEMA',
      });
  }
  return changes;
}

/**
 * The files moving the guide from its old name touches: the old copy, and every Markdown file in the
 * plugin that points at it. Sync's uncommitted-changes guard covers them too.
 */
export function guideMoveFiles(root: string, id: string): string[] {
  const plugin = `plugins/${id}`;
  const oldGuide = `${plugin}/${OLD_USER_INPUT_PATH}`;
  const pointers = markdownUnder(root, plugin).filter(
    (file) =>
      file !== oldGuide && readFileSync(join(root, file), 'utf8').includes(OLD_USER_INPUT_PATH),
  );
  return [...(existsSync(join(root, oldGuide)) ? [oldGuide] : []), ...pointers];
}

/** The Markdown files under `dir`, relative to `root`, leaving out installed dependencies. */
function markdownUnder(root: string, dir: string): string[] {
  const path = join(root, dir);
  if (!existsSync(path)) return [];
  return readdirSync(path, { withFileTypes: true }).flatMap((entry) => {
    const file = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : markdownUnder(root, file);
    return entry.name.endsWith('.md') ? [file] : [];
  });
}

/** Writes every change sync can make safely; returns the ones it left for a person. */
export function applySync(root: string, changes: Change[]): Change[] {
  const left: Change[] = [];
  for (const change of changes) {
    if (change.next === null) {
      left.push(change);
      continue;
    }
    const path = join(root, change.file);
    if (change.remove) {
      rmSync(path, { force: true });
      continue;
    }
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, change.next);
  }
  return left;
}
