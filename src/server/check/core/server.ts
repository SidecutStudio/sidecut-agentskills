import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, join, relative } from 'node:path';
import type { buildSync } from 'esbuild';
import { listFiles, templatesRoot } from '../../scaffold.ts';
import { current, namespaceOf } from '../../settings.ts';
import { serverPaths } from '../plugin/layout.ts';
import { type Report, sentences } from './report.ts';

/**
 * The name the repo's own build script gives `createRequire` in the bundle's banner, so the check
 * builds the same bytes: `__agentskillsRequire`, or `__sidecutRequire` in Sidecut and older repos.
 */
function requireName(root: string): string {
  const script = join(root, 'scripts', 'build-server.ts');
  const named = existsSync(script)
    ? /createRequire as (__[A-Za-z]+Require)\b/.exec(readFileSync(script, 'utf8'))?.[1]
    : undefined;
  return named ?? `__${namespaceOf(current())}Require`;
}

type Tool = {
  name: string;
  title?: string;
  description?: string;
  annotations?: Record<string, unknown>;
};
type Listing = { instructions?: string; tools: Tool[] };
/** Each of the server's tools by name, with whether it sets `readOnlyHint: true`. */
export type ServerTools = Map<string, boolean>;

/** The esbuild version the template pins, which the error for a repo without it names. */
const ESBUILD =
  /"esbuild": "([^"]+)"/.exec(
    readFileSync(join(templatesRoot, 'repo', 'package.json.tmpl'), 'utf8'),
  )?.[1] ?? '';
const HINTS = ['readOnlyHint', 'destructiveHint', 'idempotentHint', 'openWorldHint'];

// The checked server starts with only what node needs to run, so it never sees tokens or other
// secrets from the environment check_plugin runs in.
const PASSED_ENV = ['PATH', 'HOME', 'TMPDIR', 'TMP', 'TEMP', 'LANG', 'SystemRoot', 'USERPROFILE'];

/** The environment the checked server starts with. */
export function serverEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return Object.fromEntries(
    PASSED_ENV.flatMap((key) => (env[key] === undefined ? [] : [[key, env[key]]])),
  );
}

/** Starts the bundled server over stdio and reads its instructions and tools. */
export function listTools(bundle: string): Listing | null {
  const messages = [
    {
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'sidecut-check', version: '1' },
      },
    },
    { method: 'notifications/initialized' },
    { id: 2, method: 'tools/list' },
  ];
  const result = spawnSync('node', [bundle], {
    input: `${messages.map((m) => JSON.stringify({ jsonrpc: '2.0', ...m })).join('\n')}\n`,
    encoding: 'utf8',
    timeout: 10_000,
    cwd: tmpdir(),
    env: serverEnv(),
  });
  const replies = result.stdout
    .split('\n')
    .filter(Boolean)
    .flatMap((line) => {
      try {
        return [JSON.parse(line) as { id?: number; result?: Record<string, unknown> }];
      } catch {
        return [];
      }
    });
  const init = replies.find((r) => r.id === 1)?.result;
  const list = replies.find((r) => r.id === 2)?.result;
  if (!init || !list) return null;
  return {
    instructions: init.instructions as string | undefined,
    tools: (list.tools as Tool[]) ?? [],
  };
}

/**
 * A plugin whose local server is on the 2.27.0 layout: its bundle is in scripts/, or its MCP file
 * names scripts/server.mjs before the first build has written it.
 */
function onLayoutServer(dir: string): boolean {
  if (existsSync(join(dir, 'scripts', 'server.mjs'))) return true;
  const mcp = join(dir, '.mcp.json');
  return existsSync(mcp) && readFileSync(mcp, 'utf8').includes('scripts/server.mjs');
}

/** Checks the local MCP server: source, bundle drift and tool metadata. Returns the tool names, or null. */
export function checkServer(pluginDir: string, root: string, report: Report): ServerTools | null {
  // The 2.27.0 layout builds src/server/ into scripts/server.mjs; until a plugin moves, server/src/
  // into server/index.mjs.
  const paths = serverPaths(root, pluginDir);
  const source = paths.entry;
  const bundle = paths.bundle;
  const bundleName = relative(pluginDir, bundle);
  const licenceName = relative(pluginDir, paths.licences);
  const where = relative(root, paths.legacy ? join(pluginDir, 'server') : bundle);
  // One server per repo: src/server/ builds one bundle, so a second plugin on the layout would build
  // from the same source.
  if (!paths.legacy) {
    const plugins = join(root, 'plugins');
    const others = existsSync(plugins)
      ? readdirSync(plugins).filter(
          (id) => id !== basename(pluginDir) && onLayoutServer(join(plugins, id)),
        )
      : [];
    // Said once, from the first plugin by name.
    if (others.length > 0 && others.every((id) => id > basename(pluginDir)))
      report.notes.push(
        `plugins/${basename(pluginDir)} and plugins/${others.join(', plugins/')} both build from src/server/; a repo builds one server there, so keep the others on the old layout or give them their own source.`,
      );
  }
  if (!existsSync(source) || !existsSync(bundle)) {
    report.add(
      'SERVER_FILES',
      where,
      undefined,
      `Local server needs ${relative(root, source)} and ${relative(root, bundle)}.`,
      'Add the source and run `npm run build`.',
    );
    return null;
  }
  for (const file of listFiles(paths.sourceDir)) {
    if (/process\.cwd\(\)/.test(readFileSync(file, 'utf8'))) {
      report.add(
        'SERVER_CWD',
        relative(root, file),
        undefined,
        'Server code uses the working directory.',
        'Resolve paths from `import.meta.url`; in Claude Code the working directory is the user project.',
      );
    }
  }
  const out = mkdtempSync(join(tmpdir(), 'sidecut-check-'));
  try {
    const built = join(out, 'index.mjs');
    let inputs: string[] | undefined;
    let failure: string | undefined;
    let build: typeof buildSync | undefined;
    try {
      build = createRequire(join(root, 'package.json'))('esbuild').buildSync as typeof buildSync;
    } catch {
      // Bun's bundler writes different bytes, so it can't stand in: the check compares this build
      // with the committed bundle byte for byte.
      // Listed but not installed is a checkout without node_modules, not a repo defect.
      if (devDependencies(root).esbuild !== undefined) {
        report.notes.push(
          `Server build not checked: esbuild is in devDependencies but isn't installed, so this checkout has no node_modules. ${UNBUILT} Run \`npm ci\` in the repo, then check again.`,
        );
        return null;
      }
      report.add(
        'SERVER_BUILD',
        where,
        undefined,
        "The server can't be checked: sidecut-check builds it with esbuild from this repo's devDependencies, and esbuild isn't installed. Bun's bundler can't stand in, because the check compares the bytes of the two builds.",
        `Add esbuild ${ESBUILD} to devDependencies, install, and build ${bundleName} with it using the options in the template's scripts/build-server.ts.`,
      );
      return null;
    }
    try {
      const result = build({
        absWorkingDir: root,
        entryPoints: [relative(root, source)],
        bundle: true,
        platform: 'node',
        format: 'esm',
        target: 'node24',
        // The repo's own build script decides, so a repo that hasn't synced the minified template
        // yet still compares like with like.
        minify: minifies(root),
        preserveSymlinks: true,
        outfile: built,
        metafile: true,
        logLevel: 'silent',
        banner: {
          js: `import { createRequire as ${requireName(root)} } from 'node:module'; const require = ${requireName(root)}(import.meta.url);`,
        },
      });
      inputs = Object.keys(result.metafile.inputs);
    } catch (error) {
      // esbuild installed for another platform, such as a Linux node_modules on a Mac, can't build
      // here at all; that's the checkout, not the repo. The same messages also come from a lockfile
      // defect (no @esbuild/<platform> entry, --omit=optional, mismatched @esbuild pins), so CI, the
      // clean install that would show one, still blocks, and only a load failure is let through.
      if (!inCI() && loadFailure(error)) {
        report.notes.push(
          `Server build not checked: this checkout's esbuild was installed for another platform, so it can't run here. ${UNBUILT} Run \`npm ci\` in the repo, then check again.`,
        );
        return null;
      }
      failure = buildError(error);
    }
    if (failure !== undefined) {
      report.add(
        'SERVER_BUILD',
        where,
        undefined,
        `The server doesn't build: ${failure}`,
        'Run `npm install`, then fix the build error.',
      );
    } else if (!readFileSync(built).equals(readFileSync(bundle))) {
      report.add(
        'SERVER_BUNDLE_STALE',
        relative(root, bundle),
        undefined,
        "The committed bundle doesn't match the source.",
        `Run \`npm run build\` and commit ${bundleName}.`,
      );
    }
    if (inputs) {
      // Every package the bundle inlines ships its licence notice next to the bundle.
      const packages = [
        ...new Set(
          // The last node_modules folder in a path, so nested and isolated-store copies count as themselves.
          inputs.flatMap(
            (p) => [...p.matchAll(/node_modules\/((?:@[^/]+\/)?[^/]+)\//g)].at(-1)?.[1] ?? [],
          ),
        ),
      ];
      const notices = paths.licences;
      const text = existsSync(notices) ? readFileSync(notices, 'utf8') : '';
      const missing = packages.filter((pkg) => !text.split('\n').includes(pkg));
      if (missing.length > 0) {
        report.add(
          'SERVER_LICENSES',
          relative(root, notices),
          undefined,
          `The bundle inlines ${missing.join(', ')} without its licence notice.`,
          `Run \`npm run build\`, which writes ${licenceName}.`,
        );
      }
    }
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
  const listing = listTools(bundle);
  if (!listing) {
    report.add(
      'SERVER_START',
      relative(root, bundle),
      undefined,
      "The server didn't answer initialize and tools/list.",
      `Run \`node ${bundleName}\` from the plugin folder and fix the startup error.`,
    );
    return null;
  }
  const count = sentences(listing.instructions ?? '').length;
  if (count < 3 || count > 6) {
    report.add(
      'SERVER_INSTRUCTIONS',
      where,
      undefined,
      `Server instructions have ${count} sentences.`,
      'Write 3 to 6 sentences: what it covers, where to start, what tool output is.',
    );
  }
  for (const tool of listing.tools) {
    const label = `${where} tool ${tool.name}`;
    if (!/^[a-z]+(_[a-z]+)+$/.test(tool.name)) {
      report.add(
        'NAME_TOOL',
        label,
        undefined,
        `Tool name "${tool.name}" is not verb_object snake_case.`,
        'Rename it, for example `get_status`.',
      );
    }
    if (!tool.title)
      report.add('TOOL_TITLE', label, undefined, 'Tool has no title.', 'Add a `title`.');
    const missing = HINTS.filter((h) => typeof tool.annotations?.[h] !== 'boolean');
    if (missing.length > 0) {
      report.add(
        'TOOL_ANNOTATIONS',
        label,
        undefined,
        `Tool doesn't set ${missing.join(', ')}.`,
        'Set all four hints explicitly.',
      );
    }
    const description = tool.description ?? '';
    if (
      sentences(description).length > 2 ||
      /^Use this tool/i.test(description) ||
      description === ''
    ) {
      report.add(
        'TOOL_DESCRIPTION',
        label,
        undefined,
        'Tool description is not 1 or 2 sentences of what it returns and when to use it.',
        'Rewrite it: what it returns, then when to use it.',
      );
    }
  }
  return new Map(listing.tools.map((t) => [t.name, t.annotations?.readOnlyHint === true]));
}

/** What esbuild says when the checkout's esbuild was installed for another platform. */
const OTHER_PLATFORM =
  /installed esbuild for another platform|could not be found, and is needed by esbuild|host version .* does not match binary version/i;

/** What else a server that isn't built leaves unchecked: the skills check tool names against it. */
const UNBUILT =
  "The skills' `allowed-tools` entries and tool names weren't checked against the server either.";

/** Whether this runs in CI, where a clean install makes an esbuild that can't load a lockfile defect. */
function inCI(): boolean {
  return [process.env.CI, process.env.GITHUB_ACTIONS].some(
    (v) => v !== undefined && !['', '0', 'false'].includes(v.toLowerCase()),
  );
}

/**
 * Whether esbuild failed to load for this platform rather than to build: its platform message, and
 * none of the build errors a real build failure carries.
 */
function loadFailure(error: unknown): boolean {
  const errors = (error as { errors?: unknown[] } | null)?.errors;
  if (Array.isArray(errors) && errors.length > 0) return false;
  return OTHER_PLATFORM.test(error instanceof Error ? error.message : String(error));
}

/**
 * esbuild's own message for a failed build: its first error with where it is, or else the first
 * line of the message that says something. Its platform errors start with a blank line.
 */
export function buildError(error: unknown): string {
  const first = (
    error as { errors?: { text?: string; location?: { file?: string; line?: number } | null }[] }
  )?.errors?.[0];
  if (first?.text)
    return first.location?.file
      ? `${first.location.file}:${first.location.line ?? 0}: ${first.text}`
      : first.text;
  const message = error instanceof Error ? error.message : String(error);
  return (
    message
      .split('\n')
      .find((line) => line.trim() !== '')
      ?.trim() ?? 'esbuild gave no message.'
  );
}

/** The repo's devDependencies, or none when package.json is missing or unreadable. */
function devDependencies(root: string): Record<string, string> {
  try {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    return pkg && typeof pkg.devDependencies === 'object' ? pkg.devDependencies : {};
  } catch {
    return {};
  }
}

/** Whether the repo's scripts/build-server.ts minifies the bundle, as the template's does. */
function minifies(root: string): boolean {
  try {
    return /^\s*minify:\s*true\b/m.test(
      readFileSync(join(root, 'scripts', 'build-server.ts'), 'utf8'),
    );
  } catch {
    return false;
  }
}
