import { spawnSync } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { SOLO_FILE } from '../sidecut-profile.ts';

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
  const plan: LayoutPlan = { moves: [], pointers: [], replace: [], listed: [] };
  if (!existsSync(pluginDir)) return plan;
  const sourceDir = join(pluginDir, LEGACY_SOURCE);
  const sourceFiles = filesUnder(sourceDir);
  const sourceText = sourceFiles
    .filter((f) => /\.[cm]?[jt]sx?$|\.json$/.test(f))
    .map((f) => readFileSync(join(sourceDir, f), 'utf8'))
    .join('\n');
  const dataFiles = filesUnder(join(pluginDir, LEGACY_DATA));
  const taken = (to: string) => existsSync(join(root, to));

  // The plugin's own guides and the files Agentskills shares, unless the server reads them.
  const movedData = new Set<string>();
  for (const file of dataFiles) {
    const from = `${plugin}/${LEGACY_DATA}/${file}`;
    // A spec is no guide: it leaves the plugin for docs/, which only the author can place.
    const home =
      file.includes('/') || SPEC_NAME.test(file)
        ? undefined
        : (SHARED_HOMES[file] ?? (file.endsWith('.md') ? `references/${file}` : undefined));
    if (!home) continue;
    if (sourceText.includes(file)) {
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
    // A guide that is only a pointer left by an earlier sync has nothing left to move.
    const text = file.endsWith('.md') ? readFileSync(join(root, from), 'utf8') : '';
    if (/^This guide moved to `[^`]+`/.test(text)) continue;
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
  for (const file of dataFiles) {
    if (movedData.has(file)) continue;
    const from = `${plugin}/${LEGACY_DATA}/${file}`;
    if (plan.listed.some((l) => l.file === from)) continue;
    const text = file.endsWith('.md') ? readFileSync(join(root, from), 'utf8') : '';
    if (/^This guide moved to `[^`]+`/.test(text)) continue;
    const top = file.split('/')[0] ?? file;
    stays.set(top, [...(stays.get(top) ?? []), file]);
  }
  for (const [top, files] of stays) {
    const folder = files.some((f) => f.includes('/'));
    plan.listed.push({
      file: `${plugin}/${LEGACY_DATA}/${top}${folder ? `/ (${files.length} files)` : ''}`,
      why: SPEC_NAME.test(top)
        ? 'A spec: move it to docs/ at the repo root, outside the plugin.'
        : sourceText.includes(top)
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
    const left = dataFiles.filter((f) => !movedData.has(f));
    const readsLeftData =
      left.length > 0 &&
      (/['"`/]data['"`/]/.test(sourceText) ||
        left.some((f) => sourceText.includes(f.split('/')[0] ?? f)));
    const escapes = escapingImport(sourceDir, sourceFiles);
    const why =
      options.server === false
        ? 'The plugin ships beside other work, whose src/ is its own.'
        : sourceFiles.length === 0
          ? 'There is no server/src/ to build it from.'
          : existsSync(join(root, 'src'))
            ? 'The repo already keeps its own code in src/.'
            : escapes
              ? `Its source reaches outside server/src/ (${escapes}).`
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
    'AGENTS.md',
    'README.md',
    'CLAUDE.md',
    'package.json',
    'biome.json',
    'biome.jsonc',
    'knip.json',
    'knip.ts',
    'vitest.config.ts',
    'lefthook.yml',
    SOLO_FILE,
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
  ].filter((f) => text.test(f));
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

/** Removes the folders the moves left empty, from the deepest up. */
function dropEmpty(dir: string): void {
  if (!lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()) return;
  for (const name of readdirSync(dir)) dropEmpty(join(dir, name));
  if (readdirSync(dir).length === 0) rmdirSync(dir);
}

/** Makes the moves, leaves the pointers and rewrites old paths; returns the files it rewrote. */
export function applyLayout(root: string, id: string, plan: LayoutPlan): string[] {
  for (const { from, to } of plan.moves) move(root, from, to);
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
    for (const [old, now] of plan.replace) after = after.replaceAll(old, now);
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
