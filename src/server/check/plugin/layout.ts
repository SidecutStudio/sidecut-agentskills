import { spawnSync } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, posix, relative } from 'node:path';
import { escapeRegExp } from '../../settings.ts';
import { SOLO_FILE, SOLO_LEGACY_FILE } from '../../sidecut-profile.ts';

/**
 * The plugin layout (2.27.0): what a shipped plugin folder holds, and where each kind of file goes.
 * Guides more than one skill reads sit in `references/`, files used as they are in `assets/`, and the
 * bundled server and helpers in `scripts/`. Source, specs and test fixtures stay out of the plugin.
 */
export const LAYOUT_ENTRIES = new Set([
  '.antigravity-plugin',
  '.claude-plugin',
  '.codex-plugin',
  '.app.json',
  '.mcp.json',
  'mcp.json',
  'mcp_config.json',
  'hooks.json',
  'CHANGELOG.md',
  'LICENSE',
  'README.md',
  'assets',
  'hooks',
  'references',
  'scripts',
  'skills',
]);
/** Entries of the layout before 2.27.0, reported as `LAYOUT_LEGACY` for one release. */
export const LEGACY_ENTRIES = new Set(['server', 'agents', 'codex']);
export const LEGACY_DATA = 'server/data';
export const SERVER_BUNDLE = 'scripts/server.mjs';
export const SERVER_LICENCES = 'scripts/THIRD_PARTY_LICENSES.txt';
export const LEGACY_BUNDLE = 'server/index.mjs';
export const LEGACY_LICENCES = 'server/THIRD_PARTY_LICENSES.txt';
/** The server's source, at the repo root: outside the plugin, so it isn't installed. */
export const SERVER_SOURCE = 'src/server';
export const LEGACY_SOURCE = 'server/src';

/** Where each file Agentskills shares across plugins lives in a plugin, by name. */
export const SHARED_HOMES: Record<string, string> = {
  'user-input.md': 'references/user-input.md',
  'visual-reports.md': 'references/visual-reports.md',
  'visual-report-build.md': 'assets/visual-report/visual-report-build.md',
  'visual-report.css': 'assets/visual-report/visual-report.css',
  'visual-report.html': 'assets/visual-report/visual-report.html',
  'visual-report-geist.woff2': 'assets/visual-report/visual-report-geist.woff2',
  'visual-report-geist-mono.woff2': 'assets/visual-report/visual-report-geist-mono.woff2',
  'visual-report-geist-license.txt': 'assets/visual-report/visual-report-geist-license.txt',
  'visual-report-geist-mono-license.txt':
    'assets/visual-report/visual-report-geist-mono-license.txt',
};

/** A file name that marks a spec or a test fixture, which never ships in a plugin. */
export const SPEC_NAME = /^(?:spec|specification)\.md$|\.spec\.[cm]?[jt]sx?$/i;
export const FIXTURE_NAME = /^fixtures?$|^fixture\.|\.(?:test|fixture)\.[a-z]+$/i;

export type ServerPaths = {
  /** True while the plugin keeps the pre-2.27.0 `server/` layout. */
  legacy: boolean;
  /** The source folder and its entry, the committed bundle and its licences, all absolute. */
  sourceDir: string;
  entry: string;
  bundle: string;
  licences: string;
  /** The bundle relative to the plugin folder, as the MCP files name it. */
  bundleArg: string;
};

/** Where a plugin's local server lives: the 2.27.0 layout, or the old one until it moves. */
export function serverPaths(root: string, pluginDir: string): ServerPaths {
  const old = join(pluginDir, 'server');
  const legacy =
    !existsSync(join(pluginDir, SERVER_BUNDLE)) &&
    (existsSync(join(old, 'index.mjs')) || existsSync(join(old, 'src')));
  if (legacy)
    return {
      legacy,
      sourceDir: join(old, 'src'),
      entry: join(old, 'src', 'index.ts'),
      bundle: join(pluginDir, LEGACY_BUNDLE),
      licences: join(pluginDir, LEGACY_LICENCES),
      bundleArg: LEGACY_BUNDLE,
    };
  const source = join(root, SERVER_SOURCE);
  return {
    legacy,
    sourceDir: source,
    entry: join(source, 'index.ts'),
    bundle: join(pluginDir, SERVER_BUNDLE),
    licences: join(pluginDir, SERVER_LICENCES),
    bundleArg: SERVER_BUNDLE,
  };
}

/** Every file under `dir`, relative to it with `/`, leaving out installed dependencies and git. */
function filesUnder(dir: string, base = ''): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === '.DS_Store')
      return [];
    const rel = base ? `${base}/${entry.name}` : entry.name;
    return entry.isDirectory() ? filesUnder(join(dir, entry.name), rel) : [rel];
  });
}

export type Move = { from: string; to: string };
export type Listed = { file: string; why: string };
/** What moving a plugin to the 2.27.0 layout takes. Paths are relative to the repo root. */
export type LayoutPlan = {
  moves: Move[];
  /** Old guide paths that keep a one-line pointer to their new home for one release. */
  pointers: { file: string; text: string }[];
  /** Pointers an earlier sync left, whose release is over: removed once their new home exists. */
  removes: string[];
  /** Text replaced in the repo's files once the moves are made, longest first. */
  replace: [string, string][];
  /** Files left where they are for the author, each with the reason. */
  listed: Listed[];
};

/** A relative import in the server's source that reaches outside it, which a move would break. */
function escapingImport(sourceDir: string, files: string[]): string | null {
  for (const file of files) {
    if (!/\.[cm]?[jt]sx?$/.test(file)) continue;
    const text = readFileSync(join(sourceDir, file), 'utf8');
    for (const m of text.matchAll(/(?:from\s+|import\s*\(\s*)['"](\.{1,2}\/[^'"]+)['"]/g)) {
      const target = posix.normalize(posix.join(posix.dirname(file), m[1] ?? ''));
      if (target.startsWith('../') || target === '..') return `${file} imports ${m[1]}`;
    }
  }
  return null;
}

/** A string literal that is a web address, left out before looking for the data folder. */
const WEB_STRING = /(['"`])https?:\/\/[^'"`]*\1/g;
/**
 * A path the bundle builds into its own data folder: `join(here, 'data')`, `'../data/x'`, a template
 * such as `${here}/data/${topic}.md`, or a readdir over it. A bundle carries libraries whose own
 * `"data"` keys mean nothing here, so it's read for these shapes only.
 */
const DATA_PATH =
  /(?:join|resolve|URL)\s*\([^)]*['"`]\.{0,2}\/?data['"`/]|['"`][^'"`\s]*\/data(?:\/|['"`])|['"`]data\/|readdir(?:Sync)?\([^)]*data/i;
/**
 * The plugin's own source names its data folder at all: a quoted or path segment `data`, such as
 * `const DATA = 'data'` or `[dir, 'data', name].join('/')`. A stream's `on('data')` event and a
 * `["data"]` key aren't the folder. Sync holds every file rather than guess which name it builds.
 */
const DATA_MENTION = /['"`/]data(?:['"`/]|$)/m;
const NOT_THE_FOLDER = /\.on\(\s*['"`]data['"`]|\[\s*['"`]data['"`]\s*\]/g;
const mentionsData = (text: string) =>
  DATA_MENTION.test(text.replace(WEB_STRING, "''").replace(NOT_THE_FOLDER, ''));
const bundleBuildsData = (text: string) => DATA_PATH.test(text.replace(WEB_STRING, "''"));
/** A hook or skill script that builds the old path from segments, which sync can't rewrite. */
const SEGMENT_PATH = /['"`]server['"`]\s*,\s*['"`](?:data|index\.mjs|src)['"`]/;
/** `server/data` not followed by one literal file name: a folder or a name the script works out. */
const BUILT_OLD_PATH = /server\/data(?!\/[\w.-]+\.[A-Za-z0-9]+(?![\w$`{}]))/;

/** Files outside the server's folder that its source imports, one level deep, read as its own. */
function importedText(sourceDir: string, files: string[], root: string): string {
  const texts: string[] = [];
  for (const file of files) {
    if (!/\.[cm]?[jt]sx?$/.test(file)) continue;
    const text = readFileSync(join(sourceDir, file), 'utf8');
    for (const m of text.matchAll(/(?:from\s+|import\s*\(\s*)['"](\.{1,2}\/[^'"]+)['"]/g)) {
      const target = join(sourceDir, dirname(file), m[1] ?? '');
      if (!relative(sourceDir, target).startsWith('..')) continue;
      if (relative(root, target).startsWith('..')) continue;
      for (const candidate of [target, `${target}.ts`, `${target}.js`, `${target}.mjs`])
        if (existsSync(candidate) && lstatSync(candidate).isFile()) {
          texts.push(readFileSync(candidate, 'utf8'));
          break;
        }
    }
  }
  return texts.join('\n');
}

/** The known template line that finds the manifest from the server's source, before and after the move. */
const MANIFEST_FROM_SOURCE = (id: string): [string, string][] =>
  ['"', "'"].flatMap((q) => [
    [
      `${q}../../.claude-plugin/plugin.json${q}`,
      `${q}../../plugins/${id}/.claude-plugin/plugin.json${q}`,
    ],
  ]) as [string, string][];
/** The known SECURITY.md template line before 2.27.0, rewritten wherever it sits. */
const SECURITY_LINE: [string, string] = [
  '`node` runs `server/index.mjs`',
  '`node` runs `scripts/server.mjs`',
];
const MANIFEST_COMMENT: [string, string] = [
  '// The Claude Code manifest, from the bundled server/index.mjs or from server/src/.',
  '// The Claude Code manifest, from the bundled scripts/server.mjs or from src/server/.',
];

/**
 * A `..` path in source that also reads `import.meta`, other than the template's manifest line: it
 * means something else once the source moves from plugins/<id>/server/src/ to src/server/.
 */
function metaParent(sourceDir: string, files: string[], id: string): string | null {
  const known = new Set([
    '../.claude-plugin/plugin.json',
    '../../.claude-plugin/plugin.json',
    `../../plugins/${id}/.claude-plugin/plugin.json`,
  ]);
  for (const file of files) {
    if (!/\.[cm]?[jt]sx?$/.test(file)) continue;
    const text = readFileSync(join(sourceDir, file), 'utf8');
    if (!text.includes('import.meta')) continue;
    for (const m of text.matchAll(/(from\s+|import\s*\(\s*)?['"`](\.\.\/[^'"`]*|\.\.)['"`]/g)) {
      if (m[1]) continue;
      // A bare '..' compared or tested against, as in a path-traversal guard, is no path.
      const before = text.slice(Math.max(0, (m.index ?? 0) - 16), m.index ?? 0);
      if (m[2] === '..' && /(?:startsWith\(\s*|[!=]==?\s*)$/.test(before)) continue;
      if (!known.has(m[2] ?? '')) return `${file} finds ${m[2]} from import.meta`;
    }
  }
  return null;
}

/**
 * Whether an AGENTS.md line names the layout before 2.27.0: a `server/` path, the `codex/agents`
 * folder as a path, with or without its slash (case-sensitive, so `~/.codex/AGENTS.md` isn't it),
 * the plugin's `agents/` folder, or Codex profiles the plugin ships. A line saying none ship ("no
 * agent types or Codex profiles") is fine; the "no" has to come a few words before, in one clause.
 */
export function namesOldLayout(line: string, plugin: string): boolean {
  if (/(?:^|[\s`'"(/])server\/(?:data|src|index\.mjs)/.test(line)) return true;
  if (/(?:^|[\s`'"(])(?:[\w.-]+\/)*codex\/agents(?:\/|(?![\w-]|\.\w))/.test(line)) return true;
  if (line.includes(`${plugin}/agents/`)) return true;
  return (
    /\bCodex profiles?\b/i.test(line) &&
    !/\b(?:no|none of|never|without)\s+(?:[\w-]+\s+){0,4}Codex profiles?\b/i.test(line)
  );
}

/** AGENTS.md lines outside sync's marked blocks that still name the old layout, for the author. */
function agentsLines(root: string, plugin: string): Listed[] {
  const file = join(root, 'AGENTS.md');
  if (!existsSync(file)) return [];
  const listed: Listed[] = [];
  let inBlock = false;
  readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .forEach((line, i) => {
      if (/<!--\s*[\w-]+:start\b/.test(line)) inBlock = true;
      else if (/<!--\s*[\w-]+:end\b/.test(line)) inBlock = false;
      else if (!inBlock && namesOldLayout(line, plugin))
        listed.push({
          file: `AGENTS.md:${i + 1}`,
          why: 'Outside the blocks sync owns, it still names the layout before 2.27.0: update it by hand.',
        });
    });
  return listed;
}

/**
 * The moves that take plugin `id` from the pre-2.27.0 `server/` layout to the plugin layout. It moves
 * only what it knows: the shared guides and report kit, the plugin's own Markdown guides the server
 * doesn't read, the server's source, bundle and licences, and lists everything else for the author.
 */
export function planLayout(
  root: string,
  id: string,
  version: string,
  options: { server?: boolean } = {},
): LayoutPlan {
  const plugin = `plugins/${id}`;
  const pluginDir = join(root, plugin);
  const plan: LayoutPlan = { moves: [], pointers: [], removes: [], replace: [], listed: [] };
  if (!existsSync(pluginDir)) return plan;
  const sourceDir = join(pluginDir, LEGACY_SOURCE);
  const sourceFiles = filesUnder(sourceDir);
  const sourceText = sourceFiles
    .filter((f) => /\.[cm]?[jt]sx?$|\.json$/.test(f))
    .map((f) => readFileSync(join(sourceDir, f), 'utf8'))
    .join('\n');
  const dataFiles = filesUnder(join(pluginDir, LEGACY_DATA));
  const taken = (to: string) => existsSync(join(root, to));
  const bundleFile = join(pluginDir, LEGACY_BUNDLE);
  const bundleText = existsSync(bundleFile) ? readFileSync(bundleFile, 'utf8') : '';
  // What the server reads by name: its source, or the bundle when there's no source to read.
  const serverText = sourceFiles.length > 0 ? sourceText : bundleText;
  const outsideText = importedText(sourceDir, sourceFiles, root);
  const scripts = [
    ...filesUnder(join(pluginDir, 'hooks')).map((f) => join(pluginDir, 'hooks', f)),
    ...filesUnder(join(pluginDir, 'scripts')).map((f) => join(pluginDir, 'scripts', f)),
    ...filesUnder(join(pluginDir, 'skills'))
      .filter((f) => f.split('/')[1] === 'scripts')
      .map((f) => join(pluginDir, 'skills', f)),
  ].filter((f) => /\.(?:[cm]?[jt]sx?|sh|py)$/.test(f));
  const scriptText = (f: string) => readFileSync(f, 'utf8');
  const segmented = scripts.find((f) => SEGMENT_PATH.test(scriptText(f)));
  const built = scripts.find((f) => BUILT_OLD_PATH.test(scriptText(f)));
  const escaping = escapingImport(sourceDir, sourceFiles);
  // Anything that might find server/data/ by a name it works out holds every file there, and the
  // server too: sync would rather list a file than move one the server still reads.
  const dataBlocked =
    mentionsData(sourceText) || mentionsData(outsideText)
      ? "The server's source names its data folder, so a file it reads by a worked-out name could move."
      : bundleBuildsData(bundleText)
        ? 'The bundled server builds paths into its data folder, so a file it reads by a worked-out name could move.'
        : escaping
          ? `The server's source reaches outside server/src/ (${escaping}), where code sync doesn't read could find server/data/.`
          : segmented
            ? `${relative(root, segmented).replaceAll('\\', '/')} builds the old server/ path from segments, which sync can't rewrite.`
            : built
              ? `${relative(root, built)} names server/data/ without one literal file name, which sync can't rewrite.`
              : null;
  const isPointer = (file: string) =>
    file.endsWith('.md') &&
    /^This guide moved to `[^`]+`/.test(readFileSync(join(pluginDir, LEGACY_DATA, file), 'utf8'));
  // A pointer an earlier Agentskills release's sync left has done its release (2.28.0): it goes
  // once its target exists. A pointer a plugin wrote itself says when it goes, so it's listed.
  for (const file of dataFiles.filter(isPointer)) {
    const from = `${plugin}/${LEGACY_DATA}/${file}`;
    const text = readFileSync(join(pluginDir, LEGACY_DATA, file), 'utf8');
    const target = /^This guide moved to `([^`]+)`/.exec(text)?.[1];
    const wrote = / in Agentskills (\d+)\.(\d+)\.\d+;/.exec(text);
    // Only the exact one line sync wrote goes; a pointer someone added to is theirs to check.
    const exact = new RegExp(
      `^This guide moved to \`${escapeRegExp(target ?? '')}\` in Agentskills \\d+\\.\\d+\\.\\d+; read it there, from the loaded plugin root\\.\\n?$`,
    ).test(text);
    const [major, minor] = version.split('.').map(Number);
    const older =
      wrote !== null &&
      (Number(wrote[1]) < (major ?? 0) ||
        (Number(wrote[1]) === major && Number(wrote[2]) < (minor ?? 0)));
    if (!target || !existsSync(join(pluginDir, target))) continue;
    if (older && exact) plan.removes.push(from);
    else if (older)
      plan.listed.push({
        file: from,
        why: `A pointer to ${target} with more than the line sync wrote; remove it by hand once its text is in ${target}.`,
      });
    else if (!wrote)
      plan.listed.push({
        file: from,
        why: `A pointer to ${target}; remove it when the release it was kept for is over.`,
      });
  }
  if (dataBlocked) {
    const live = dataFiles.filter((f) => !isPointer(f));
    if (live.length > 0)
      plan.listed.push({
        file: `${plugin}/${LEGACY_DATA}/ (${live.length} files)`,
        why: `${dataBlocked} Move them, and the code that finds them, by hand: guides to references/, files used as they are to assets/.`,
      });
  }

  // The plugin's own guides and the files Agentskills shares, unless the server reads them.
  const movedData = new Set<string>();
  for (const file of dataBlocked ? [] : dataFiles) {
    const from = `${plugin}/${LEGACY_DATA}/${file}`;
    // A pointer left by an earlier sync has nothing left to move, and its new home exists by design.
    if (isPointer(file)) continue;
    // A spec is no guide: it leaves the plugin for docs/, which only the author can place.
    const home =
      file.includes('/') || SPEC_NAME.test(file)
        ? undefined
        : (SHARED_HOMES[file] ?? (file.endsWith('.md') ? `references/${file}` : undefined));
    if (!home) continue;
    if (serverText.includes(file)) {
      plan.listed.push({
        file: from,
        why: `The server reads it, so it stays until its path code moves it to ${plugin}/${home}.`,
      });
      continue;
    }
    const to = `${plugin}/${home}`;
    if (taken(to)) {
      plan.listed.push({ file: from, why: `${to} already exists; keep one of the two.` });
      continue;
    }
    plan.moves.push({ from, to });
    movedData.add(file);
    plan.replace.push([`${LEGACY_DATA}/${file}`, home]);
    if (file.endsWith('.md'))
      plan.pointers.push({
        file: from,
        text: `This guide moved to \`${home}\` in Agentskills ${version}; read it there, from the loaded plugin root.\n`,
      });
  }
  // What stays is listed once per top-level entry of server/data/, so a folder of recipes is one line.
  const stays = new Map<string, string[]>();
  for (const file of dataBlocked ? [] : dataFiles) {
    if (movedData.has(file)) continue;
    const from = `${plugin}/${LEGACY_DATA}/${file}`;
    if (plan.listed.some((l) => l.file === from)) continue;
    if (isPointer(file)) continue;
    const top = file.split('/')[0] ?? file;
    stays.set(top, [...(stays.get(top) ?? []), file]);
  }
  for (const [top, files] of stays) {
    const folder = files.some((f) => f.includes('/'));
    plan.listed.push({
      file: `${plugin}/${LEGACY_DATA}/${top}${folder ? `/ (${files.length} files)` : ''}`,
      why: SPEC_NAME.test(top)
        ? 'A spec: move it to docs/ at the repo root, outside the plugin.'
        : serverText.includes(top)
          ? 'The server reads it: move it under assets/ with the code that finds it.'
          : 'Not a file sync knows: move it to references/ (a guide skills read), assets/ (used as it is) or out of the plugin (source, specs, tests).',
    });
  }

  // The server: its source leaves the plugin and its bundle goes to scripts/, unless the code finds
  // files beside itself or reaches outside its folder, which only the author can move safely.
  const bundle = `${plugin}/${LEGACY_BUNDLE}`;
  const hasServer = sourceFiles.length > 0 || existsSync(join(root, bundle));
  if (hasServer) {
    // The bundle moves from server/ to scripts/, the same depth, so paths from it to the plugin root
    // still hold; only a path into server/data/ for a file left there would break.
    const left = dataFiles.filter((f) => !movedData.has(f) && !isPointer(f));
    const readsLeftData =
      left.length > 0 &&
      (mentionsData(sourceText) || left.some((f) => sourceText.includes(f.split('/')[0] ?? f)));
    const escapes =
      escapingImport(sourceDir, sourceFiles) ?? metaParent(sourceDir, sourceFiles, id);
    const why =
      options.server === false
        ? 'The plugin ships beside other work, whose src/ is its own.'
        : sourceFiles.length === 0
          ? 'There is no server/src/ to build it from.'
          : existsSync(join(root, 'src'))
            ? 'The repo already keeps its own code in src/.'
            : escapes
              ? `Its source reaches outside server/src/ (${escapes}).`
              : dataBlocked
                ? dataBlocked
                : readsLeftData
                  ? 'Its source reads server/data/, which keeps files sync left.'
                  : null;
    if (why) {
      for (const f of [bundle, `${plugin}/${LEGACY_SOURCE}/`])
        plan.listed.push({
          file: f,
          why: `${why} Move the source to ${SERVER_SOURCE}/ and the bundle to ${plugin}/${SERVER_BUNDLE} by hand.`,
        });
    } else {
      for (const file of sourceFiles)
        plan.moves.push({
          from: `${plugin}/${LEGACY_SOURCE}/${file}`,
          to: `${SERVER_SOURCE}/${file}`,
        });
      for (const [old, now] of [
        [LEGACY_BUNDLE, SERVER_BUNDLE],
        [LEGACY_LICENCES, SERVER_LICENCES],
      ] as const)
        if (existsSync(join(pluginDir, old)))
          plan.moves.push({ from: `${plugin}/${old}`, to: `${plugin}/${now}` });
      plan.replace.push(
        [`${plugin}/${LEGACY_SOURCE}/`, `${SERVER_SOURCE}/`],
        [`${plugin}/${LEGACY_SOURCE}`, SERVER_SOURCE],
        ['plugins/*/server/src', SERVER_SOURCE],
        [LEGACY_BUNDLE, SERVER_BUNDLE],
        [LEGACY_LICENCES, SERVER_LICENCES],
        ["'server', 'index.mjs'", "'scripts', 'server.mjs'"],
        ...MANIFEST_FROM_SOURCE(id),
        MANIFEST_COMMENT,
        SECURITY_LINE,
      );
    }
  }
  for (const old of ['agents', 'codex'])
    for (const file of filesUnder(join(pluginDir, old)))
      plan.listed.push({
        file: `${plugin}/${old}/${file}`,
        why:
          old === 'agents'
            ? "Move the subagent's prompt beside the skill that starts it, as skills/<skill>/references/<role>-agent.md, and have the skill start a general subagent with it."
            : 'A Codex profile built from agents/: it goes once agents/ is empty and `npm run build` runs.',
      });
  plan.listed.push(...agentsLines(root, plugin));
  plan.replace.sort((a, b) => b[0].length - a[0].length);
  return plan;
}

/** Text files the moves can leave pointing at an old path, relative to the repo root. */
function rewriteTargets(root: string, id: string): string[] {
  const plugin = `plugins/${id}`;
  const text = /\.(?:md|json|jsonc|toml|ya?ml|[cm]?[jt]sx?)$/;
  const tsconfigs = readdirSync(root).filter((f) => /^tsconfig(?:\.[\w-]+)?\.json$/.test(f));
  const repoFiles = [
    ...tsconfigs,
    'README.md',
    'SECURITY.md',
    'RELEASING.md',
    'CONTRIBUTING.md',
    '.gitattributes',
    'CLAUDE.md',
    'package.json',
    'biome.json',
    'biome.jsonc',
    'knip.json',
    'knip.ts',
    'vitest.config.ts',
    'lefthook.yml',
    SOLO_FILE,
    SOLO_LEGACY_FILE,
  ].filter((f) => existsSync(join(root, f)));
  const under = (dir: string) => filesUnder(join(root, dir)).map((f) => `${dir}/${f}`);
  return [
    ...repoFiles,
    ...['docs', 'tests', 'scripts', SERVER_SOURCE, '.github/workflows'].flatMap(under),
    // The plugin's own text, but never its CHANGELOG, which records the old paths as history, a
    // pointer left at an old guide path, or a generated bundle in scripts/.
    ...under(plugin).filter(
      (f) =>
        f !== `${plugin}/CHANGELOG.md` &&
        !f.startsWith(`${plugin}/${LEGACY_DATA}/`) &&
        !f.startsWith(`${plugin}/scripts/`),
    ),
  ].filter((f) => text.test(f) || f === '.gitattributes');
}

/**
 * The replacements for one file: inside the plugin a path relative to it is the plugin's own, but
 * outside it only the `plugins/<id>/`-prefixed forms and the known build-script segments are ours, so
 * an app beside the plugin keeps its own `server/data/` mentions.
 */
function replacementsFor(
  file: string,
  id: string,
  replace: [string, string][],
): [string, string][] {
  const plugin = `plugins/${id}/`;
  if (file.startsWith(plugin)) return replace;
  return replace
    .map(([old, now]): [string, string] =>
      old.startsWith('plugins/') || /['"`]/.test(old) || old.startsWith('//')
        ? [old, now]
        : now.startsWith(`${SERVER_SOURCE}`)
          ? [old, now]
          : [`${plugin}${old}`, `${plugin}${now}`],
    )
    .sort((a, b) => b[0].length - a[0].length);
}

/** Moves a file with `git mv`, or renames it when the folder isn't a git checkout. */
function move(root: string, from: string, to: string): void {
  mkdirSync(dirname(join(root, to)), { recursive: true });
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')),
  );
  const git = spawnSync('git', ['mv', '-k', from, to], { cwd: root, env, encoding: 'utf8' });
  if (git.status !== 0 || !existsSync(join(root, to))) renameSync(join(root, from), join(root, to));
}

/**
 * Removes a file with `git rm`, or from the disk when the repo doesn't track it. A tracked file
 * `git rm` refuses (local changes) stays, with a message: git's safety holds.
 */
function remove(root: string, file: string): void {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')),
  );
  const rm = spawnSync('git', ['rm', '-q', '--', file], { cwd: root, env, encoding: 'utf8' });
  if (rm.status === 0 || !existsSync(join(root, file))) return;
  const tracked =
    spawnSync('git', ['ls-files', '--error-unmatch', '--', file], {
      cwd: root,
      env,
      encoding: 'utf8',
    }).status === 0;
  if (tracked)
    console.error(`Left ${file}: git rm refused it (${rm.stderr.trim() || 'local changes'}).`);
  else unlinkSync(join(root, file));
}

/** Removes the folders the moves left empty, from the deepest up. */
function dropEmpty(dir: string): void {
  if (!lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()) return;
  for (const name of readdirSync(dir)) dropEmpty(join(dir, name));
  if (readdirSync(dir).length === 0) rmdirSync(dir);
}

/** Makes the moves, leaves the pointers and rewrites old paths; returns the files it rewrote. */
export function applyLayout(root: string, id: string, plan: LayoutPlan): string[] {
  for (const { from, to } of plan.moves) move(root, from, to);
  for (const file of plan.removes) remove(root, file);
  for (const { file, text } of plan.pointers) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  }
  dropEmpty(join(root, 'plugins', id, 'server'));
  const rewritten: string[] = [];
  if (plan.replace.length === 0) return rewritten;
  // A guide moved to references/ that linked a sibling now in assets/ gets the link's new path.
  const homes = new Map(
    plan.moves.map(({ from, to }) => [from.split('/').at(-1) ?? from, to] as const),
  );
  for (const file of rewriteTargets(root, id)) {
    const before = readFileSync(join(root, file), 'utf8');
    let after = before;
    for (const [old, now] of replacementsFor(file, id, plan.replace))
      after = after.replaceAll(old, now);
    if (plan.moves.some((m) => m.to === file) && file.endsWith('.md'))
      after = after.replace(/\]\((\.\/)?([\w.-]+)\)/g, (link, _dot, name: string) => {
        const target = homes.get(name);
        if (!target || posix.dirname(target) === posix.dirname(file)) return link;
        return `](${posix.relative(posix.dirname(file), target)})`;
      });
    if (after !== before) {
      writeFileSync(join(root, file), after);
      rewritten.push(file);
    }
  }
  return rewritten;
}
