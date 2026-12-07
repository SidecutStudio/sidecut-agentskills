import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { antigravityFiles } from '../../antigravity.ts';
import { readCases } from '../../eval/cases.ts';
import {
  brandColorOf,
  displayNameOf,
  listFiles,
  pluginIdPattern,
  renderFile,
  settingsVars,
  skillPrefixOf,
} from '../../scaffold.ts';
import { current, repoSettings } from '../../settings.ts';
import { type Report, sameJson, sentences } from '../core/report.ts';
import { checkServer, type ServerTools } from '../core/server.ts';
import {
  checkMarkdown,
  type MarkdownDoc,
  paragraphAfter,
  parseMarkdown,
  sections,
  tableAfter,
} from '../docs/markdown.ts';
import { checkScanText } from '../docs/scan-text.ts';
import { stampProblems } from './evals-stamp.ts';
import {
  FIXTURE_NAME,
  LAYOUT_ENTRIES,
  LEGACY_ENTRIES,
  SERVER_SOURCE,
  SPEC_NAME,
  serverPaths,
} from './layout.ts';
import { checkSkills } from './skills.ts';

const PLUGIN_ENTRIES = new Set([...LAYOUT_ENTRIES, ...LEGACY_ENTRIES]);
const SHARED_FIELDS = [
  'name',
  'version',
  'description',
  'author',
  'homepage',
  'repository',
  'license',
  'keywords',
];
const INTERFACE_FIELDS = [
  'displayName',
  'shortDescription',
  'longDescription',
  'developerName',
  'category',
  'capabilities',
  'websiteURL',
  'defaultPrompt',
  'brandColor',
  'composerIcon',
  'logo',
];
const SEMVER = /^\d+\.\d+\.\d+$/;
const README_USAGE_SECTIONS = new Set(['Use', 'Usage', 'Features', 'Commands']);
const GUARANTEES_LEAD = /^(?:\*\*|__)?(?:guarantees?|what it guarantees|promises?)\b[:*]/i;
const CHANGELOG_SECTIONS = ['Added', 'Changed', 'Fixed', 'Removed'];

type Json = Record<string, unknown>;

function readJson(path: string, root: string, report: Report): Json | null {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as Json;
  } catch {
    report.add(
      'JSON_INVALID',
      relative(root, path),
      undefined,
      'File is not valid JSON.',
      'Fix the JSON.',
    );
    return null;
  }
}

function checkKeys(
  obj: Json,
  expected: string[],
  file: string,
  report: Report,
  code: string,
): void {
  const keys = Object.keys(obj);
  if (keys.join() !== expected.join()) {
    report.add(
      code,
      file,
      undefined,
      `Fields are ${keys.join(', ')}.`,
      `Use exactly, in order: ${expected.join(', ')}.`,
    );
  }
}

function emptyDirs(dir: string): string[] {
  const entries = readdirSync(dir);
  const found = entries.length === 0 ? [dir] : [];
  for (const name of entries) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) found.push(...emptyDirs(path));
  }
  return found;
}

function pngSize(path: string): [number, number] | null {
  const bytes = readFileSync(path);
  if (bytes.length < 24 || bytes.toString('ascii', 12, 16) !== 'IHDR') return null;
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

/**
 * Antigravity's manifest, MCP config and hooks follow from the Claude Code and Codex files, which
 * the rest of the checker holds to the house style. Sync writes them; here they must match.
 */
function checkAntigravity(pluginDir: string, root: string, report: Report): void {
  const want = antigravityFiles(pluginDir);
  if (!want) return; // MANIFEST_MISSING or JSON_INVALID already names the cause
  const sync =
    'Run `npm exec --no -- sidecut-sync`, which writes it from the Claude Code and Codex files.';
  for (const { path, text } of want) {
    const full = join(pluginDir, path);
    const file = relative(root, full);
    const have = existsSync(full) ? readFileSync(full, 'utf8') : null;
    if (text === null) {
      if (have !== null)
        report.add(
          'ANTIGRAVITY_UNEXPECTED',
          file,
          undefined,
          `${path} has nothing to describe: the plugin has no ${path === 'mcp_config.json' ? '.mcp.json' : 'hook Antigravity runs'}.`,
          'Delete it.',
        );
      continue;
    }
    if (have === null) {
      report.add('ANTIGRAVITY_MISSING', file, undefined, `${path} is missing.`, sync);
      continue;
    }
    let same = false;
    try {
      same = sameJson(JSON.parse(have), JSON.parse(text));
    } catch {}
    if (!same)
      report.add(
        'ANTIGRAVITY_SYNC',
        file,
        undefined,
        `${path} doesn't match the plugin's Claude Code and Codex files.`,
        sync,
      );
  }
}

/** Where each pre-2.27.0 folder's files go in the plugin layout. */
const LEGACY_HINTS: Record<string, string> = {
  server: `Move guides skills read to references/, files used as they are to assets/, the bundle to scripts/server.mjs and the source to ${SERVER_SOURCE}/ at the repo root; \`sidecut-sync --fix\` moves the files it knows.`,
  agents:
    "Move each subagent's prompt beside the skill that starts it, as skills/<skill>/references/<role>-agent.md.",
  codex: 'Codex profiles are built from agents/; they go with it.',
};

/**
 * What the plugin layout keeps out of a shipped plugin: source, specs and test fixtures, and a
 * references/ folder that holds anything but guides. Exact since 2.28.0.
 */
function checkShippedFiles(pluginDir: string, root: string, report: Report): void {
  for (const path of listFiles(pluginDir)) {
    const rel = relative(pluginDir, path).split(/[\\/]/);
    if (LEGACY_ENTRIES.has(rel[0] ?? '') || rel.includes('node_modules')) continue;
    const name = rel.at(-1) ?? '';
    // A template renders into another repo, where its own rules apply.
    if (name.endsWith('.tmpl')) continue;
    const why = /\.[cm]?tsx?$/.test(name)
      ? 'TypeScript source ships in the plugin.'
      : SPEC_NAME.test(name)
        ? 'A spec ships in the plugin.'
        : rel.some((part) => FIXTURE_NAME.test(part))
          ? 'A test fixture ships in the plugin.'
          : rel[0] === 'references' && (rel.length > 2 || !name.endsWith('.md'))
            ? 'references/ holds only Markdown guides, with no folder below it.'
            : null;
    if (why)
      report.add(
        'PLUGIN_LAYOUT',
        relative(root, path),
        undefined,
        why,
        'Source goes to src/ at the repo root, specs to docs/, test fixtures to tests/fixtures/; a file the plugin uses as it is goes to assets/.',
      );
  }
}

function checkLayout(pluginDir: string, root: string, report: Report): void {
  for (const name of readdirSync(pluginDir)) {
    if (name === '.DS_Store') continue;
    if (LEGACY_ENTRIES.has(name))
      report.add(
        'LAYOUT_LEGACY',
        relative(root, join(pluginDir, name)),
        undefined,
        `"${name}/" is the plugin layout before 2.27.0.`,
        LEGACY_HINTS[name] ?? 'Move or remove it.',
      );
    if (!PLUGIN_ENTRIES.has(name)) {
      const hint =
        name === 'plugin.json'
          ? 'Codex reads .codex-plugin/plugin.json; a root plugin.json stops it loading hooks.'
          : name === 'commands'
            ? 'Turn commands into skills.'
            : name === 'evals'
              ? 'Move evaluation cases to the repository root, outside the installed plugin.'
              : 'Move or remove it.';
      report.add(
        'PLUGIN_ENTRY_UNEXPECTED',
        relative(root, join(pluginDir, name)),
        undefined,
        `"${name}" isn't part of the plugin layout.`,
        hint,
      );
    }
  }
  for (const dir of emptyDirs(pluginDir)) {
    report.add(
      'PLUGIN_EMPTY_FOLDER',
      relative(root, dir),
      undefined,
      'Empty folder.',
      'Remove it.',
    );
  }
  const assets = join(pluginDir, 'assets');
  const icon = join(assets, 'icon.png');
  if (existsSync(assets)) {
    for (const name of readdirSync(assets)) {
      if (
        name !== 'icon.png' &&
        name !== '.DS_Store' &&
        !statSync(join(assets, name)).isDirectory()
      )
        report.add(
          'PLUGIN_ASSET',
          relative(root, join(assets, name)),
          undefined,
          'A file at the top of assets/ other than icon.png.',
          'Put it in a folder named for what it is part of, such as assets/visual-report/.',
        );
    }
  }
  const size = existsSync(icon) ? pngSize(icon) : null;
  if (size?.[0] !== 512 || size[1] !== 512) {
    report.add(
      'PLUGIN_ICON',
      relative(root, icon),
      undefined,
      'assets/icon.png is missing or not a 512 by 512 PNG.',
      'Add a 512 by 512 PNG.',
    );
  }
  if (existsSync(join(pluginDir, 'agents'))) {
    for (const name of readdirSync(join(pluginDir, 'agents'))) {
      if (!/^[a-z]+\.md$/.test(name)) {
        report.add(
          'NAME_AGENT',
          relative(root, join(pluginDir, 'agents', name)),
          undefined,
          'Subagent file is not a one-word role noun.',
          'Rename it, for example `reviewer.md`.',
        );
      }
      // Codex loads subagents only from a project's .codex/agents/, so each one ships as a profile.
      const prefix = skillPrefixOf(relative(join(pluginDir, '..'), pluginDir));
      const profile = join(
        pluginDir,
        'codex',
        'agents',
        `${prefix}-${name.replace(/\.md$/, '')}.toml`,
      );
      if (!existsSync(profile)) {
        report.add(
          'AGENT_CODEX_PROFILE',
          relative(root, profile),
          undefined,
          'The subagent has no Codex profile.',
          'Run `npm run build`, which writes codex/agents/ from agents/.',
        );
      }
    }
  }
}

function checkManifests(
  pluginDir: string,
  id: string,
  repoName: string | null,
  root: string,
  report: Report,
): Json | null {
  const claudePath = join(pluginDir, '.claude-plugin', 'plugin.json');
  const portablePath = join(pluginDir, '.codex-plugin', 'plugin.json');
  for (const path of [claudePath, portablePath]) {
    if (!existsSync(path))
      report.add(
        'MANIFEST_MISSING',
        relative(root, path),
        undefined,
        'Manifest is missing.',
        'Add it from the template.',
      );
  }
  if (!existsSync(claudePath) || !existsSync(portablePath)) return null;
  const claude = readJson(claudePath, root, report);
  const portable = readJson(portablePath, root, report);
  if (!claude || !portable) return null;
  const claudeFile = relative(root, claudePath);
  const portableFile = relative(root, portablePath);
  checkKeys(claude, SHARED_FIELDS, claudeFile, report, 'MANIFEST_FIELDS');
  // Codex finds each part through a path in its manifest, and only what exists is listed.
  const paths: Json = { skills: './skills/' };
  if (existsSync(join(pluginDir, 'mcp.json'))) paths.mcpServers = './mcp.json';
  if (existsSync(join(pluginDir, '.app.json'))) paths.apps = './.app.json';
  if (existsSync(join(pluginDir, 'hooks', 'codex-hooks.json')))
    paths.hooks = './hooks/codex-hooks.json';
  checkKeys(
    portable,
    [...SHARED_FIELDS, ...Object.keys(paths), 'interface'],
    portableFile,
    report,
    'MANIFEST_FIELDS',
  );
  for (const [field, value] of Object.entries(paths)) {
    if (portable[field] !== value)
      report.add(
        'MANIFEST_CODEX_PATH',
        portableFile,
        undefined,
        `"${field}" is not "${value}".`,
        'Set it.',
      );
  }
  for (const field of SHARED_FIELDS) {
    if (!sameJson(claude[field], portable[field])) {
      report.add(
        'MANIFEST_SYNC',
        portableFile,
        undefined,
        `"${field}" differs from .claude-plugin/plugin.json.`,
        'Make the shared fields identical.',
      );
    }
  }
  const s = current();
  if (claude.name !== id || !pluginIdPattern().test(id)) {
    report.add(
      'MANIFEST_NAME',
      claudeFile,
      undefined,
      `Name must be the folder name "${id}" in the form ${s.prefix}<name>.`,
      'Rename the plugin or its folder.',
    );
  }
  if (typeof claude.version !== 'string' || !SEMVER.test(claude.version)) {
    report.add('MANIFEST_VERSION', claudeFile, undefined, 'Version is not x.y.z.', 'Use SemVer.');
  }
  const description = String(claude.description ?? '');
  if (
    description.length > 120 ||
    !description.endsWith('.') ||
    sentences(description).length !== 1
  ) {
    report.add(
      'MANIFEST_DESCRIPTION',
      claudeFile,
      undefined,
      'Description is not one sentence of at most 120 characters.',
      'Shorten it to one sentence ending with a full stop.',
    );
  }
  const author = { name: s.authorName, url: s.authorUrl };
  const authorOk = s.authorName
    ? sameJson(claude.author, author)
    : isRecord(claude.author) && typeof claude.author.name === 'string';
  if (!authorOk) {
    report.add(
      'MANIFEST_AUTHOR',
      claudeFile,
      undefined,
      s.authorName ? `Author is not ${s.authorName}.` : 'Author has no name.',
      s.authorName ? `Use \`${JSON.stringify(author)}\`.` : 'Set author.name.',
    );
  }
  if (s.homepage && claude.homepage !== s.homepage)
    report.add(
      'MANIFEST_HOMEPAGE',
      claudeFile,
      undefined,
      `Homepage is not ${s.homepage}.`,
      'Set it.',
    );
  const repository = String(claude.repository ?? '');
  const owner = s.org || /^https:\/\/github\.com\/([\w.-]+)\//.exec(repository)?.[1] || '';
  const repoOk = repoName
    ? repository === `https://github.com/${owner}/${repoName}`
    : Boolean(owner) && repository.startsWith(`https://github.com/${owner}/`);
  if (!repoOk)
    report.add(
      'MANIFEST_REPOSITORY',
      claudeFile,
      undefined,
      `Repository "${repository}" is not this ${owner || 'GitHub'} repo.`,
      'Point it at the GitHub repo.',
    );
  if (claude.license !== 'MIT')
    report.add(
      'MANIFEST_LICENSE',
      claudeFile,
      undefined,
      'License is not MIT.',
      'Set `"license": "MIT"`.',
    );
  const keywords = Array.isArray(claude.keywords) ? (claude.keywords as string[]) : [];
  if (
    keywords.length < 3 ||
    keywords.length > 8 ||
    keywords.some((k) => k !== k.toLowerCase() || k === id)
  ) {
    report.add(
      'MANIFEST_KEYWORDS',
      claudeFile,
      undefined,
      'Keywords are not 3 to 8 lowercase words without the plugin id.',
      'Fix the keyword list.',
    );
  }
  const ui = (portable.interface ?? {}) as Json;
  checkKeys(ui, INTERFACE_FIELDS, portableFile, report, 'MANIFEST_INTERFACE');
  const expected: Json = {
    displayName: displayNameOf(id),
    shortDescription: description,
    developerName: s.authorName || ui.developerName,
    websiteURL: s.homepage || ui.websiteURL,
    composerIcon: './assets/icon.png',
    logo: './assets/icon.png',
  };
  for (const [key, value] of Object.entries(expected)) {
    if (ui[key] !== value)
      report.add(
        'MANIFEST_INTERFACE',
        portableFile,
        undefined,
        `interface.${key} is not "${value}".`,
        'Set it.',
      );
  }
  const long = sentences(String(ui.longDescription ?? '')).length;
  if (long < 2 || long > 3)
    report.add(
      'MANIFEST_INTERFACE',
      portableFile,
      undefined,
      'longDescription is not 2 or 3 sentences.',
      'Rewrite it in 2 or 3 sentences.',
    );
  const prompts = Array.isArray(ui.defaultPrompt) ? (ui.defaultPrompt as string[]) : [];
  if (prompts.length < 1 || prompts.length > 3 || prompts.some((p) => p.length > 128)) {
    report.add(
      'MANIFEST_INTERFACE',
      portableFile,
      undefined,
      'defaultPrompt is not 1 to 3 prompts of at most 128 characters.',
      'Fix the prompt list.',
    );
  }
  if (ui.brandColor !== s.brandColor) {
    report.add(
      'MANIFEST_INTERFACE',
      portableFile,
      undefined,
      `brandColor isn't the settings' ${s.brandColor}.`,
      `Use ${s.brandColor}.`,
    );
  }
  return claude;
}

function isRecord(value: unknown): value is Json {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function checkApps(pluginDir: string, id: string, root: string, report: Report): void {
  const path = join(pluginDir, '.app.json');
  if (!existsSync(path)) return;
  const file = relative(root, path);
  const config = readJson(path, root, report);
  const apps = config?.apps;
  if (
    !isRecord(config) ||
    Object.keys(config).join() !== 'apps' ||
    !isRecord(apps) ||
    Object.keys(apps).length === 0
  ) {
    report.add(
      'APP_DECLARATION',
      file,
      undefined,
      'The app file must contain a nonempty apps object.',
      'Use { "apps": { "<name>": { "id": "<verified connector id>" } } }.',
    );
    return;
  }
  const key = skillPrefixOf(id);
  if (Object.keys(apps).join() !== key) {
    report.add(
      'APP_KEY',
      file,
      undefined,
      `The app must be named "${key}", matching its direct MCP fallback.`,
      `Use "${key}" as the app declaration key.`,
    );
  }
  for (const [name, app] of Object.entries(apps)) {
    if (
      !isRecord(app) ||
      typeof app.id !== 'string' ||
      !app.id.trim() ||
      /\s|:\/\/|^plugin[_-]|^gpt-/.test(app.id) ||
      Object.keys(app).some((field) => !['id', 'category'].includes(field)) ||
      (app.category !== undefined && typeof app.category !== 'string')
    ) {
      report.add(
        'APP_DECLARATION',
        file,
        undefined,
        `App "${name}" needs a connector id and may have a category string.`,
        'Copy the verified connector id, not a plugin id or server URL; keep credentials out of the declaration.',
      );
    }
  }
  const mcpPath = join(pluginDir, 'mcp.json');
  if (!existsSync(mcpPath)) return;
  const mcp = readJson(mcpPath, root, report);
  const fallback = isRecord(mcp?.mcpServers) ? mcp.mcpServers[key] : undefined;
  // Codex suppresses this named direct route when it uses the managed app.
  // A local server here would lose its tools in ChatGPT-backed sessions.
  if (!isRecord(fallback) || fallback.type !== 'http' || typeof fallback.url !== 'string') {
    report.add(
      'APP_MCP_ROUTE',
      relative(root, mcpPath),
      undefined,
      `The app's direct fallback must be a remote HTTP server named "${key}".`,
      'Use the same declaration name for the managed app and its hosted MCP fallback; do not shadow a local server.',
    );
  }
}

function checkMcp(pluginDir: string, id: string, root: string, report: Report): ServerTools | null {
  const claudePath = join(pluginDir, '.mcp.json');
  const portablePath = join(pluginDir, 'mcp.json');
  const hasClaude = existsSync(claudePath);
  const hasPortable = existsSync(portablePath);
  if (!hasClaude && !hasPortable) return null;
  if (hasClaude !== hasPortable) {
    report.add(
      'MCP_PAIR',
      relative(root, pluginDir),
      undefined,
      'Only one of .mcp.json and mcp.json exists.',
      'Add the other; Claude Code reads .mcp.json and Codex reads mcp.json.',
    );
    return null;
  }
  const claude = readJson(claudePath, root, report);
  const portable = readJson(portablePath, root, report);
  if (!claude || !portable) return null;
  const claudeFile = relative(root, claudePath);
  const portableFile = relative(root, portablePath);
  checkKeys(claude, ['mcpServers'], claudeFile, report, 'MCP_FIELDS');
  checkKeys(portable, ['mcpServers'], portableFile, report, 'MCP_FIELDS');
  const a = (claude.mcpServers ?? {}) as Record<string, Json>;
  const b = (portable.mcpServers ?? {}) as Record<string, Json>;
  const key = skillPrefixOf(id);
  if (Object.keys(a).join() !== key || Object.keys(b).join() !== key) {
    report.add(
      'MCP_KEY',
      claudeFile,
      undefined,
      `Each MCP file must define one server named "${key}".`,
      `Name the server "${key}" in both files.`,
    );
  }
  let local = false;
  for (const [name, server] of Object.entries(a)) {
    const other = b[name] ?? {};
    if (server.url) {
      if (!sameJson(server, { type: 'http', url: server.url }) || !sameJson(other, server)) {
        report.add(
          'MCP_REMOTE',
          claudeFile,
          undefined,
          `Remote server "${name}" isn't the same \`type: http\` and \`url\` in .mcp.json and mcp.json.`,
          'Use only `type` and `url`.',
        );
      }
    } else {
      local = true;
      // scripts/server.mjs, or server/index.mjs while the plugin keeps the pre-2.27.0 layout.
      const bundle = serverPaths(root, pluginDir).bundleArg;
      if (!sameJson(server, { command: 'node', args: [`\${CLAUDE_PLUGIN_ROOT}/${bundle}`] })) {
        report.add(
          'MCP_LOCAL',
          claudeFile,
          undefined,
          `Server "${name}" isn't node running \${CLAUDE_PLUGIN_ROOT}/${bundle}.`,
          'Use only `command` and `args` as the template does.',
        );
      }
      if (
        // Codex fills in no root variable for MCP servers, but resolves `cwd` from the plugin root.
        !sameJson(other, { command: 'node', args: [bundle], cwd: '.' })
      ) {
        report.add(
          'MCP_LOCAL',
          portableFile,
          undefined,
          `Server "${name}" isn't node running ${bundle} with \`cwd: "."\`.`,
          'Use `command`, `args` and `cwd` as the template does.',
        );
      }
    }
  }
  return local ? checkServer(pluginDir, root, report) : null;
}

function kebab(event: string): string {
  return event.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
}

function checkHookConfig(
  config: Json,
  file: string,
  registered: Set<string>,
  report: Report,
): void {
  for (const [event, groups] of Object.entries((config.hooks ?? {}) as Record<string, Json[]>)) {
    for (const group of groups) {
      for (const handler of (group.hooks ?? []) as Json[]) {
        // Claude Code takes the interpreter in `command` and the script in `args`; Codex takes one line.
        const args = handler.args as unknown;
        const match = Array.isArray(args)
          ? handler.command === 'node' && args.length === 1
            ? /^\$\{CLAUDE_PLUGIN_ROOT\}\/hooks\/([a-z0-9-]+\.mjs)$/.exec(String(args[0]))
            : null
          : /^node "\$\{CLAUDE_PLUGIN_ROOT\}\/hooks\/([a-z0-9-]+\.mjs)"$/.exec(
              String(handler.command ?? ''),
            );
        if (!match) {
          report.add(
            'HOOK_COMMAND',
            file,
            undefined,
            `A ${event} hook doesn't run \`\${CLAUDE_PLUGIN_ROOT}/hooks/<file>.mjs\` with node.`,
            'Use `"command": "node"` with the script as the only `args` entry in hooks.json, and the one-line node command in codex-hooks.json.',
          );
          continue;
        }
        const script = match[1] ?? '';
        registered.add(script);
        if (!script.startsWith(`${kebab(event)}-`)) {
          report.add(
            'NAME_HOOK',
            file,
            undefined,
            `Hook ${script} doesn't start with its event, ${kebab(event)}.`,
            `Rename it to ${kebab(event)}-<what>.mjs.`,
          );
        }
        if (typeof handler.timeout !== 'number' || handler.timeout > 5) {
          report.add(
            'HOOK_TIMEOUT',
            file,
            undefined,
            `Hook ${script} has no timeout of 5 or less.`,
            'Add `"timeout": 5`.',
          );
        }
      }
    }
  }
}

function checkHooks(pluginDir: string, root: string, report: Report): void {
  const dir = join(pluginDir, 'hooks');
  if (!existsSync(dir)) return;
  const configPath = join(dir, 'hooks.json');
  if (!existsSync(configPath) || !readJson(configPath, root, report)) {
    report.add(
      'HOOKS_CONFIG',
      relative(root, configPath),
      undefined,
      'hooks/ has no valid hooks.json.',
      'Add hooks.json or remove the folder.',
    );
    return;
  }
  // Claude Code reads hooks.json; Codex reads codex-hooks.json, named in its manifest.
  const registered = new Set<string>();
  const byHost = new Map<string, Set<string>>();
  for (const name of ['hooks.json', 'codex-hooks.json']) {
    const path = join(dir, name);
    const config = existsSync(path) ? readJson(path, root, report) : null;
    const scripts = new Set<string>();
    if (config) checkHookConfig(config, relative(root, path), scripts, report);
    for (const script of scripts) registered.add(script);
    byHost.set(name, scripts);
  }
  // Every hook runs in both hosts, so each script is registered in both files.
  const claudeHooks = [...(byHost.get('hooks.json') ?? [])].sort().join();
  const codexHooks = [...(byHost.get('codex-hooks.json') ?? [])].sort().join();
  if (claudeHooks !== codexHooks) {
    report.add(
      'HOOK_PARITY',
      relative(root, join(dir, 'codex-hooks.json')),
      undefined,
      "hooks.json and codex-hooks.json don't register the same scripts.",
      'Register every hook script in both, with the event and matcher each host uses.',
    );
  }
  const scripts = readdirSync(dir).filter((n) => n.endsWith('.mjs'));
  for (const name of scripts) {
    const path = join(dir, name);
    if (!registered.has(name))
      report.add(
        'HOOK_UNREGISTERED',
        relative(root, path),
        undefined,
        'Hook script is not registered.',
        'Register it in hooks.json or codex-hooks.json, or delete it.',
      );
    const text = readFileSync(path, 'utf8');
    if (/\bfetch\(|node:https?|node:net|node:dgram/.test(text)) {
      report.add(
        'HOOK_NETWORK',
        relative(root, path),
        undefined,
        'Hook uses the network.',
        'Hooks make no network calls.',
      );
    }
    if (name === 'post-tool-use-skill-log.mjs') {
      const canonical = renderFile(
        `plugin/hooks/${name}.tmpl`,
        settingsVars(relative(join(pluginDir, '..'), pluginDir)),
      );
      if (text !== canonical) {
        report.add(
          'HOOK_SKILL_LOG',
          relative(root, path),
          undefined,
          'The usage log hook differs from the template copy.',
          'Copy it again from the sidecut-agentskills template.',
        );
      }
    }
  }
  for (const name of registered) {
    if (!scripts.includes(name))
      report.add(
        'HOOK_MISSING',
        relative(root, dir),
        undefined,
        `Registered hook ${name} doesn't exist.`,
        'Add the script or remove the entry.',
      );
  }
}

/** When evals are generated from another repo, each copied folder must still match its hash. */
function checkEvalsSource(root: string, report: Report): void {
  for (const problem of stampProblems(root))
    report.add(
      'EVAL_SOURCE',
      problem.file,
      undefined,
      problem.message,
      'Edit the evals at their source and sync again, or delete evals-source.json to own them here.',
    );
}

function checkEvals(skills: string[], root: string, report: Report): void {
  const dir = join(root, 'evals');
  const cases = existsSync(dir)
    ? readdirSync(dir).filter((n) => statSync(join(dir, n)).isDirectory())
    : [];
  // A router's name prefixes its specialist skills. A specialist's case covers that skill only.
  const bySpecificity = [...skills].sort((a, b) => b.length - a.length);
  const covered = new Set<string>();
  let hasNegative = false;
  for (const name of cases) {
    const where = relative(root, join(dir, name));
    const owner = bySpecificity.find((s) => name.startsWith(`${s}-`));
    const prompt = join(dir, name, 'prompt.md');
    const text =
      existsSync(prompt) && statSync(prompt).isFile() ? readFileSync(prompt, 'utf8') : '';
    const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(text)?.[1] ?? '';
    // When the plugin's own prefix starts with "negative", the tag disambiguates its near misses.
    if (
      /^negative-[a-z0-9-]+$/.test(name) &&
      (!owner || /^tags:\s*\[negative\]/m.test(frontmatter))
    )
      hasNegative = true;
    else if (owner) covered.add(owner);
    else {
      report.add(
        'EVAL_NAME',
        where,
        undefined,
        'Eval case is not named <skill>-<what> or negative-<what>.',
        'Rename it after the skill it tests.',
      );
    }
    if (!text.startsWith('---\n')) {
      report.add(
        'EVAL_PROMPT',
        where,
        undefined,
        'Eval case has no prompt.md with frontmatter.',
        'Add prompt.md with tags, runs, max_turns and allowed_tools.',
      );
    }
    const graders = join(dir, name, 'graders');
    if (!existsSync(graders) || !readdirSync(graders).some((g) => g.endsWith('.md'))) {
      report.add(
        'EVAL_GRADERS',
        where,
        undefined,
        'Eval case has no graders.',
        'Add at least one graders/*.md file.',
      );
    }
  }
  // The same reader sidecut-eval runs, so a case it can't turn into a test fails here, in CI too,
  // with no eval runner installed.
  // Only the Sidecut profile runs evals through sidecut-eval's converter; elsewhere Claude Code's own
  // plugin eval runs them, which takes graders the converter doesn't.
  if (repoSettings(root).profile === 'sidecut')
    for (const p of readCases(root).problems)
      report.add(
        'EVAL_CASE',
        p.where,
        undefined,
        p.message,
        'Fix the case at its source (evals-source.json says where), or here if the repo owns it.',
      );
  if (cases.length > 0 && !hasNegative) {
    report.add(
      'EVAL_MISSING',
      relative(root, dir),
      undefined,
      'There is no negative- eval case.',
      'Add evals/negative-<what>/ for a request the skill under test should leave to another route.',
    );
  }
  for (const skill of skills) {
    if (!covered.has(skill)) {
      report.add(
        'EVAL_MISSING',
        relative(root, dir),
        undefined,
        `Skill ${skill} has no eval case.`,
        `Add evals/${skill}-<what>/ with a trigger case.`,
      );
    }
  }
}

function checkReadmeOpening(
  doc: MarkdownDoc,
  h1Line: number,
  firstSectionLine: number,
  file: string,
  report: Report,
): void {
  let firstProse: number | null = null;
  let firstStruct: number | null = null;
  for (let i = h1Line; i < firstSectionLine - 1; i++) {
    const line = doc.lines[i] ?? '';
    if (doc.inCode[i] || line.trim() === '' || /^<!--/.test(line.trim())) continue;
    if (/^\s*(- |\* |\d+\. )|^\|/.test(line)) {
      if (firstStruct === null) firstStruct = i;
    } else if (firstProse === null) {
      firstProse = i;
    }
  }
  if (firstProse === null && firstStruct === null) {
    report.add(
      'README_DESCRIPTION',
      file,
      h1Line + 2,
      'README has no opening paragraph before the first section.',
      'Open with what the plugin is and what using it feels like.',
    );
    return;
  }
  const firstProseText = firstProse !== null ? (doc.lines[firstProse] ?? '').trim() : '';
  if (
    firstProse === null ||
    (firstStruct !== null && firstStruct < firstProse) ||
    GUARANTEES_LEAD.test(firstProseText)
  ) {
    report.add(
      'README_OPENING',
      file,
      (firstStruct ?? firstProse ?? h1Line) + 1,
      'README opens with a table or list of guarantees before saying what the plugin is.',
      'Open with one bold line saying what the plugin is and a short paragraph on what using it feels like.',
    );
  }
}

function checkReadme(
  pluginDir: string,
  _description: string,
  skills: { name: string; firstSentence: string }[],
  root: string,
  report: Report,
): void {
  const path = join(pluginDir, 'README.md');
  if (!existsSync(path)) {
    report.add(
      'README_MISSING',
      relative(root, path),
      undefined,
      'Plugin has no README.md.',
      'Add it from the template.',
    );
    return;
  }
  const file = relative(root, path);
  const text = readFileSync(path, 'utf8');
  const doc = parseMarkdown(path, text);
  checkMarkdown(doc, text, root, report, { skipH1Case: true });
  const h1 = doc.headings.find((h) => h.level === 1);
  const id = relative(join(pluginDir, '..'), pluginDir);
  if (!h1 || h1.text !== displayNameOf(id))
    report.add(
      'README_TITLE',
      file,
      h1?.line ?? 1,
      h1 ? `H1 is not "${displayNameOf(id)}".` : 'README has no `# <Display name>` heading.',
      'Use the display name.',
    );
  const found = sections(doc);
  if (h1) checkReadmeOpening(doc, h1.line, found[0]?.line ?? doc.lines.length + 1, file, report);
  const names = found.map((h) => h.text);
  const installAt = names.indexOf('Install');
  const whatAt = names.indexOf('What it does');
  const lastUsageAt = names.reduce(
    (last, name, idx) => (README_USAGE_SECTIONS.has(name) ? idx : last),
    -1,
  );
  if (installAt < 0) {
    report.add(
      'README_SECTIONS',
      file,
      found[0]?.line,
      'README has no Install section.',
      'Add `## Install` right after the opening paragraphs.',
    );
  } else if (installAt !== 0) {
    report.add(
      'README_SECTIONS',
      file,
      found[installAt]?.line,
      '`## Install` must come before other sections.',
      'Move `## Install` right after the opening paragraphs, before usage and features.',
    );
  } else if (whatAt >= 0 && (whatAt < installAt || (lastUsageAt >= 0 && whatAt < lastUsageAt))) {
    report.add(
      'README_SECTIONS',
      file,
      found[whatAt]?.line,
      '`## What it does` must go after install and usage.',
      'Move the skills table below `## Install` and usage/features.',
    );
  }
  const whatItDoes = found.find((h) => h.text === 'What it does');
  if (whatItDoes) {
    // A name cell may link to the skill's page: [`name`](.../docs/skills/name.md).
    const rows = tableAfter(doc, whatItDoes).map((row, i) =>
      i === 0
        ? row
        : row.map((cell, j) =>
            j === 0
              ? cell.replace(
                  /^\[`([^`]+)`\]\((?:[^)\s]*\/)?docs\/skills\/([^)\s/]+)\.md\)$/,
                  (m, name: string, page: string) => (name === page ? `\`${name}\`` : m),
                )
              : cell,
          ),
    );
    const want = [['Skill', 'Does'], ...skills.map((s) => [`\`${s.name}\``, s.firstSentence])];
    if (!sameJson(rows, want)) {
      report.add(
        'README_SKILLS',
        file,
        whatItDoes.line,
        "The skill table doesn't match the skills.",
        "List every skill once, in name order, with its description's first sentence.",
      );
    }
  }
  const install = /\n## Install\n([\s\S]*?)(?=\n## |$)/.exec(text)?.[1];
  if (install !== undefined && !/^ {0,3}(```|~~~)/m.test(install)) {
    const at = found.find((h) => h.text === 'Install');
    report.add(
      'README_INSTALL_BLOCK',
      file,
      at?.line,
      'The Install section has no code block.',
      'Put the install commands in a code block, as the template does.',
    );
  }
  const license = found.find((h) => h.text === 'License');
  if (license && paragraphAfter(doc, license.line)?.text !== 'MIT. See [LICENSE](LICENSE).') {
    report.add(
      'README_LICENSE',
      file,
      license.line,
      'License section is not "MIT. See [LICENSE](LICENSE)."',
      'Use that line.',
    );
  }
}

function checkChangelog(pluginDir: string, version: string, root: string, report: Report): void {
  const path = join(pluginDir, 'CHANGELOG.md');
  if (!existsSync(path)) {
    report.add(
      'CHANGELOG_MISSING',
      relative(root, path),
      undefined,
      'Plugin has no CHANGELOG.md.',
      'Add it.',
    );
    return;
  }
  const file = relative(root, path);
  const text = readFileSync(path, 'utf8');
  const doc = parseMarkdown(path, text);
  checkMarkdown(doc, text, root, report, { allowDates: true });
  if (doc.headings[0]?.text !== 'Changelog' || doc.headings[0]?.level !== 1) {
    report.add(
      'CHANGELOG_TITLE',
      file,
      1,
      'CHANGELOG does not open with `# Changelog`.',
      'Start with `# Changelog`.',
    );
  }
  const versions: string[] = [];
  let subsections: string[] = [];
  const flush = (line: number) => {
    const sorted = [...subsections].sort(
      (x, y) => CHANGELOG_SECTIONS.indexOf(x) - CHANGELOG_SECTIONS.indexOf(y),
    );
    if (
      subsections.some((s) => !CHANGELOG_SECTIONS.includes(s)) ||
      subsections.join() !== sorted.join()
    ) {
      report.add(
        'CHANGELOG_SECTIONS',
        file,
        line,
        'Entry sections are not Added, Changed, Fixed, Removed in order.',
        'Use only those, in that order.',
      );
    }
    subsections = [];
  };
  for (const h of doc.headings.slice(1)) {
    if (h.level === 2) {
      flush(h.line);
      const match = /^\[(\d+\.\d+\.\d+)\] - \d{4}-\d{2}-\d{2}$/.exec(h.text);
      if (!match)
        report.add(
          'CHANGELOG_ENTRY',
          file,
          h.line,
          'Entry heading is not `## [x.y.z] - YYYY-MM-DD`.',
          'Fix the heading.',
        );
      else versions.push(match[1] ?? '');
    } else if (h.level === 3) subsections.push(h.text);
  }
  flush(doc.lines.length);
  if (versions[0] !== version) {
    report.add(
      'VERSION_SYNC',
      file,
      undefined,
      `Newest entry is ${versions[0] ?? 'missing'}, the manifests say ${version}.`,
      'Add an entry for the current version.',
    );
  }
  const numeric = versions.map((v) => v.split('.').map(Number));
  for (let i = 1; i < numeric.length; i++) {
    const [x, y] = [numeric[i - 1] ?? [], numeric[i] ?? []];
    const newer =
      (x[0] ?? 0) - (y[0] ?? 0) || (x[1] ?? 0) - (y[1] ?? 0) || (x[2] ?? 0) - (y[2] ?? 0);
    if (newer <= 0)
      report.add(
        'CHANGELOG_ORDER',
        file,
        undefined,
        'Entries are not newest first.',
        'Order entries by version, newest first.',
      );
  }
}

export type PluginResult = { version: string | null };

/** Checks one plugin folder. `repoName` is set when the repo exists to ship this plugin. */
export function checkPlugin(
  pluginDir: string,
  root: string,
  report: Report,
  repoName: string | null,
): PluginResult {
  const id = relative(join(pluginDir, '..'), pluginDir);
  checkLayout(pluginDir, root, report);
  checkShippedFiles(pluginDir, root, report);
  const manifest = checkManifests(pluginDir, id, repoName, root, report);
  checkApps(pluginDir, id, root, report);
  const tools = checkMcp(pluginDir, id, root, report);
  const skills = checkSkills(pluginDir, root, report, tools, id, brandColorOf(pluginDir));
  checkHooks(pluginDir, root, report);
  checkAntigravity(pluginDir, root, report);
  if (repoName) {
    checkEvals(
      skills.map((s) => s.name),
      root,
      report,
    );
    checkEvalsSource(root, report);
  }
  const version = typeof manifest?.version === 'string' ? manifest.version : null;
  checkReadme(pluginDir, String(manifest?.description ?? ''), skills, root, report);
  if (version) checkChangelog(pluginDir, version, root, report);
  checkScanText(pluginDir, root, report);
  for (const path of listFiles(pluginDir)) {
    if (
      path.endsWith('.md') &&
      !path.includes('/skills/') &&
      !/\/(README|CHANGELOG)\.md$/.test(path)
    ) {
      const text = readFileSync(path, 'utf8');
      checkMarkdown(parseMarkdown(path, text), text, root, report);
    }
  }
  return { version };
}
