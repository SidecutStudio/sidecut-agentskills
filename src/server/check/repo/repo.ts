import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'smol-toml';
import { ownVersion } from '../../scaffold.ts';
import {
  current,
  escapeRegExp,
  marketplaceName,
  packageConfig,
  REPO_FILE,
  repoSettings,
  useSettings,
} from '../../settings.ts';
import {
  PRIVATE_ACTIONS,
  SOLO_END,
  SOLO_FILE,
  SOLO_HEADINGS,
  SOLO_LEGACY_FILE,
  SOLO_SETUP,
  SOLO_START,
  soloSettings,
} from '../../sidecut-profile.ts';
import {
  freeHostedLines,
  git,
  ignoredBy,
  isHostedOnly,
  jobsOf,
  readFleet,
  readGitignore,
} from '../core/fleet.ts';
import {
  checkDocSet,
  checkShape,
  checkSoloBlock,
  repoKind,
  rootPluginManifest,
} from '../core/kinds.ts';
import type { Report } from '../core/report.ts';
import { biomeSchemaMismatch, planSync, replaceBiomeSchema } from '../core/sync.ts';
import { checkDocs } from '../docs/docs.ts';
import { checkMarkdown, parseMarkdown, sections, tableAfter } from '../docs/markdown.ts';
import { checkModelIds } from '../docs/model-ids.ts';
import { checkPlugin } from '../plugin/plugin.ts';
import { checkSkillDocs } from '../plugin/skills.ts';
import { checkSoloSettings } from './solo.ts';
import { checkTestGitEnv } from './test-git-env.ts';
import { checkWindows } from './windows.ts';

export { jobsOf };

const REQUIRED_ENTRIES = [
  '.github',
  '.gitignore',
  'AGENTS.md',
  'CHANGELOG.md',
  'CLAUDE.md',
  'LICENSE',
  'README.md',
  'SECURITY.md',
  'biome.json',
  'package-lock.json',
  'lefthook.yml',
  'package.json',
  'plugins',
  'scripts',
  'tests',
  'evals',
  'tsconfig.json',
];
const OPTIONAL_ENTRIES = [
  // Solo's settings folder, and its settings file before 0.49.0.
  '.solo',
  SOLO_LEGACY_FILE,
  'evals-source.json',
  '.git',
  'node_modules',
  'vitest.config.ts',
  'bin',
  // The server's source since the plugin layout (2.27.0), outside the installed plugin.
  'src',
  'VOICE.md',
  'RELEASING.md',
  'docs',
  '.claude-plugin',
  '.agents',
  REPO_FILE,
];
/** The install source a public repo carries for each host, at the paths each host reads. */
const MARKETPLACES = ['.claude-plugin/marketplace.json', '.agents/plugins/marketplace.json'];
const CHECK_STEPS = [
  'biome check .',
  'tsc --noEmit',
  'npm run style',
  'npm test',
  'node scripts/build-server.ts --check',
];

/** Whether the `&&` steps of `script` include every one of `steps`, in that order. */
function inOrder(script: string, steps: string[]): boolean {
  let at = 0;
  for (const step of script.split('&&').map((s) => s.trim())) if (step === steps[at]) at++;
  return at === steps.length;
}
const AGENTS_SECTIONS = ['Read this when', 'Commands', 'Layout', 'Rules', 'Decisions'];

/** What sync --fix writes for a missing AGENTS.md section that has one obvious starting point. */
const AGENTS_STUBS: Record<string, string> = {
  'Read this when':
    "| You're working on | Read |\n| --- | --- |\n| What the plugin does, installing it | [README.md](README.md) |\n| What changed in each version | [CHANGELOG.md](CHANGELOG.md) |",
  Decisions:
    '- One line per settled decision an agent would otherwise reopen, with no dates or history.',
};

/** AGENTS.md with each missing stub section added before the next required one, in order. */
export function withAgentsSections(text: string): string {
  const lines = text.split('\n');
  const at = new Map<string, number>();
  let fenced = false;
  lines.forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    const m = fenced ? null : /^## (.+?)\s*$/.exec(line);
    if (m?.[1] && !at.has(m[1])) at.set(m[1], i);
  });
  const soloAt = lines.findIndex((l) => l.includes(SOLO_START));
  const inserts: [number, string][] = [];
  AGENTS_SECTIONS.forEach((name, index) => {
    const stub = AGENTS_STUBS[name];
    if (at.has(name) || stub === undefined) return;
    const next = AGENTS_SECTIONS.slice(index + 1)
      .map((s) => at.get(s))
      .find((n) => n !== undefined);
    const where = next ?? (soloAt >= 0 ? soloAt : lines.length);
    inserts.push([where, `## ${name}\n\n${stub}\n`]);
  });
  for (const [where, block] of inserts.sort((a, b) => b[0] - a[0])) {
    if (where < lines.length) lines.splice(where, 0, ...block.split('\n'));
    else {
      // At the end: one blank line before the section and a final newline after it.
      while (lines.length && lines.at(-1) === '') lines.pop();
      lines.push('', ...block.split('\n'));
    }
  }
  return lines.join('\n');
}

const isRealDir = (path: string) => {
  const stat = lstatSync(path);
  return stat.isDirectory() && !stat.isSymbolicLink();
};

/**
 * Whether a host folder holds only what the host leaves in a checkout, with nothing tracked:
 * files the repo's .gitignore ignores, such as the Codex subagent profiles skills copy into
 * `.codex/agents/`, plus, for `.claude`, git worktrees Claude Code registered under
 * `.claude/worktrees/`.
 */
const HOST_FOLDERS = ['.claude', '.codex'];

function onlyHostState(root: string, folder: string): boolean {
  const dir = join(root, folder);
  if (!isRealDir(dir)) return false;
  const top = git(root, 'rev-parse', '--show-toplevel')?.trim();
  if (!top || realpathSync(top) !== realpathSync(root)) return false;
  if (git(root, 'ls-files', '-z', '--', folder) !== '') return false;
  const registered = new Set(
    (git(root, 'worktree', 'list', '--porcelain', '-z') ?? '')
      .split('\0')
      .filter((line) => line.startsWith('worktree '))
      .flatMap((line) => {
        // A registered worktree whose folder was deleted can't be the one found here.
        const path = line.slice('worktree '.length);
        return existsSync(path) ? [realpathSync(path)] : [];
      }),
  );
  return readdirSync(dir).every((name) => {
    const path = join(dir, name);
    if (folder === '.claude' && name === 'worktrees' && isRealDir(path))
      return readdirSync(path).every(
        (tree) => isRealDir(join(path, tree)) && registered.has(realpathSync(join(path, tree))),
      );
    return git(root, 'check-ignore', '-q', '--', `${folder}/${name}`) !== undefined;
  });
}

/**
 * The repo's installed sidecut-check, from node_modules, must be the tag package.json pins, or
 * `npm run style` checks other rules than CI does. It reads node_modules rather than this
 * checker's own version, which is the marketplace plugin's when check_plugin runs it.
 */
function checkCheckerVersion(root: string, report: Report): void {
  const read = (path: string) => {
    try {
      return JSON.parse(readFileSync(join(root, path), 'utf8')) as {
        version?: string;
        devDependencies?: Record<string, string>;
      };
    } catch {
      return null;
    }
  };
  const pinned = /#v(\d+\.\d+\.\d+)$/.exec(
    read('package.json')?.devDependencies?.['sidecut-agentskills'] ?? '',
  )?.[1];
  const installed = read('node_modules/sidecut-agentskills/package.json')?.version;
  if (pinned && installed && pinned !== installed)
    report.add(
      'REPO_CHECKER_VERSION',
      'package.json',
      undefined,
      `package.json pins sidecut-agentskills v${pinned}, but node_modules holds v${installed}, so \`npm run style\` can differ from CI.`,
      'Run `npm install`, then check again.',
    );
}

function checkTopLevel(root: string, report: Report): void {
  const gitignore = readGitignore(root);
  const top = git(root, 'rev-parse', '--show-toplevel')?.trim();
  const inGit = Boolean(top && realpathSync(top) === realpathSync(root));
  const entries = readdirSync(root).filter(
    (n) =>
      !ignoredBy(gitignore, n) &&
      !(inGit && git(root, 'check-ignore', '-q', '--', n) !== undefined) &&
      !(HOST_FOLDERS.includes(n) && onlyHostState(root, n)),
  );
  for (const name of entries) {
    if (!REQUIRED_ENTRIES.includes(name) && !OPTIONAL_ENTRIES.includes(name)) {
      report.add(
        'REPO_ENTRY_UNEXPECTED',
        name,
        undefined,
        `"${name}" isn't part of the repo layout.`,
        'Move it into the plugin, tests/ or scripts/, or remove it.',
      );
    }
  }
  for (const name of REQUIRED_ENTRIES) {
    if (!entries.includes(name))
      report.add(
        'REPO_ENTRY_MISSING',
        name,
        undefined,
        `"${name}" is missing.`,
        'Add it from the template.',
      );
  }
}

function checkLicense(root: string, report: Report): void {
  const license = existsSync(join(root, 'LICENSE'))
    ? readFileSync(join(root, 'LICENSE'), 'utf8')
    : '';
  const s = current();
  if (s.license !== 'MIT') {
    if (license.trim() === '')
      report.add(
        'REPO_LICENSE',
        'LICENSE',
        1,
        'LICENSE is empty.',
        `Add the ${s.license} licence.`,
      );
    return;
  }
  const holder = s.authorName ? escapeRegExp(s.authorName) : '.+';
  if (!new RegExp(`^MIT License\\n\\nCopyright \\(c\\) \\d{4} ${holder}\\n`).test(license)) {
    report.add(
      'REPO_LICENSE',
      'LICENSE',
      1,
      `LICENSE is not MIT with "Copyright (c) <year> ${s.authorName || '<author>'}".`,
      'Copy the template LICENSE.',
    );
  }
}

function checkPackage(
  root: string,
  id: string,
  version: string | null,
  report: Report,
): Record<string, string> {
  const path = join(root, 'package.json');
  if (!existsSync(path)) return {};
  const pkg = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
  if (pkg.name !== id)
    report.add(
      'REPO_PACKAGE_NAME',
      'package.json',
      undefined,
      `Name is not "${id}".`,
      'Use the plugin id.',
    );
  if (version && pkg.version !== version) {
    report.add(
      'VERSION_SYNC',
      'package.json',
      undefined,
      `Version is ${pkg.version}, the manifests say ${version}.`,
      'Make them the same.',
    );
  }
  if (!/^npm@\d+\.\d+\.\d+$/.test(String(pkg.packageManager ?? ''))) {
    report.add(
      'REPO_PACKAGE_MANAGER',
      'package.json',
      undefined,
      '`packageManager` is not a pinned npm@x.y.z.',
      'Set it, for example `npm@11.19.1`.',
    );
  }
  const scripts = (pkg.scripts ?? {}) as Record<string, string>;
  if (!inOrder(scripts.check ?? '', CHECK_STEPS)) {
    report.add(
      'REPO_CHECK_SCRIPT',
      'package.json',
      undefined,
      '`check` leaves out a standard step or changes their order.',
      `Run these in this order, adding the repo's own steps anywhere: \`${CHECK_STEPS.join(' && ')}\`.`,
    );
  }
  if (!scripts.style)
    report.add(
      'REPO_STYLE_SCRIPT',
      'package.json',
      undefined,
      'There is no `style` script.',
      'Add `"style": "sidecut-check"`.',
    );
  if (!inOrder(scripts.build ?? '', ['node scripts/build-server.ts']))
    report.add(
      'REPO_BUILD_SCRIPT',
      'package.json',
      undefined,
      '`build` does not run `node scripts/build-server.ts`.',
      'Add it, so the bundle and its licences are built the same way everywhere.',
    );
  for (const [name, spec] of Object.entries({
    ...(pkg.dependencies as object),
    ...(pkg.devDependencies as object),
  }) as [string, string][]) {
    if (!/^(\d+\.\d+\.\d+|github:[^#]+#.+|file:.+)$/.test(spec)) {
      report.add(
        'REPO_PINNED',
        'package.json',
        undefined,
        `${name} is "${spec}", not a pinned version.`,
        'Pin an exact version, or a tag for a GitHub dependency.',
      );
    }
  }
  return scripts;
}

function checkAgents(
  root: string,
  id: string,
  scripts: Record<string, string>,
  report: Report,
): void {
  const path = join(root, 'AGENTS.md');
  if (!existsSync(path)) return;
  const text = readFileSync(path, 'utf8');
  const doc = parseMarkdown(path, text);
  checkMarkdown(doc, text, root, report, { skipH1Case: true });
  const h1 = doc.headings.find((h) => h.level === 1);
  if (h1?.text !== id)
    report.add('AGENTS_TITLE', 'AGENTS.md', h1?.line, `H1 is not "${id}".`, `Use \`# ${id}\`.`);
  const found = sections(doc).map((h) => h.text);
  const solo = current().workflow === 'solo';
  const before = found.filter((s) => !SOLO_HEADINGS.includes(s));
  if (before.join('|') !== AGENTS_SECTIONS.join('|')) {
    const missing = AGENTS_SECTIONS.filter((s) => !before.includes(s));
    const extra = before.filter((s) => !AGENTS_SECTIONS.includes(s));
    // Only missing stub sections, with the rest in order, have one right answer.
    const fixable =
      extra.length === 0 &&
      missing.length > 0 &&
      missing.every((s) => s in AGENTS_STUBS) &&
      AGENTS_SECTIONS.filter((s) => before.includes(s)).join('|') === before.join('|');
    const parts = [
      missing.length ? `missing ${missing.join(', ')}` : '',
      extra.length ? `not expected: ${extra.join(', ')}` : '',
    ].filter(Boolean);
    report.add(
      'AGENTS_SECTIONS',
      'AGENTS.md',
      undefined,
      `Sections are not ${AGENTS_SECTIONS.join(', ')}${parts.length ? ` (${parts.join('; ')})` : ''}.`,
      fixable
        ? 'Run `npm exec --no -- sidecut-sync --fix`, which adds the missing sections in order, then fill them in.'
        : solo
          ? `Use exactly those, then the ${SOLO_HEADINGS[0]} section.`
          : 'Use exactly those.',
      fixable
        ? { what: `Added ${missing.join(' and ')} to AGENTS.md.`, apply: withAgentsSections }
        : undefined,
    );
  }
  const ending = new RegExp(`${escapeRegExp(SOLO_START)}[\\s\\S]*${escapeRegExp(SOLO_END)}\\n$`);
  if (solo && !ending.test(text)) {
    report.add(
      'AGENTS_SOLO',
      'AGENTS.md',
      undefined,
      `AGENTS.md does not end with the ${SOLO_HEADINGS[0]} markers.`,
      SOLO_SETUP,
    );
  }
  checkSoloBlock(root, text, report, true);
  const commands = sections(doc).find((h) => h.text === 'Commands');
  if (commands) {
    const rows = tableAfter(doc, commands)
      .slice(1)
      .map((r) => r[0] ?? '');
    const want = Object.keys(scripts).map((s) => `\`npm run ${s}\``);
    if (rows.join() !== want.join()) {
      report.add(
        'AGENTS_COMMANDS',
        'AGENTS.md',
        commands.line,
        "The command table doesn't match package.json scripts.",
        'List every script once, in package.json order.',
      );
    }
  }
  const layout = sections(doc).find((h) => h.text === 'Layout');
  if (layout && !doc.lines.slice(layout.line).join('\n').split(/\n## /)[0]?.includes('```text')) {
    report.add(
      'AGENTS_LAYOUT',
      'AGENTS.md',
      layout.line,
      'Layout has no `text` tree.',
      'Add a `text` fence with the top two levels.',
    );
  }
}

function checkCi(root: string, report: Report): void {
  const dir = join(root, '.github', 'workflows');
  if (!existsSync(join(dir, 'check.yml'))) {
    report.add(
      'CI_MISSING',
      '.github/workflows/check.yml',
      undefined,
      'There is no check workflow.',
      'Copy check.yml from the template.',
    );
  }
  if (!existsSync(join(dir, 'release.yml'))) {
    report.add(
      'CI_RELEASE',
      '.github/workflows/release.yml',
      undefined,
      'There is no release workflow.',
      'Copy release.yml from the template, so merging a version bump publishes it.',
    );
  }
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    const file = `.github/workflows/${name}`;
    const text = readFileSync(join(dir, name), 'utf8');
    // Hosted macOS and Windows are free in a public repo: a job in a workflow started only by hand, which refuses to
    // run once the repo is private, may use them. Never a pull request gate.
    const free = freeHostedLines(text);
    text.split('\n').forEach((line, i) => {
      const uses = /uses:\s*([^\s#]+)/.exec(line)?.[1];
      if (uses && !uses.startsWith('./') && !/@[0-9a-f]{40}$/.test(uses)) {
        report.add(
          'CI_PIN',
          file,
          i + 1,
          `${uses} is not pinned by full SHA.`,
          'Pin the action to a 40-character commit SHA.',
        );
      }
      if (/runs-on:.*(macos|windows)/i.test(line) && !free.has(i + 1)) {
        report.add(
          'CI_RUNNER',
          file,
          i + 1,
          'Job runs on hosted macOS or Windows.',
          "Use `ubuntu-24.04`, or in a private repo the runner picker the repo's CI mode uses. A public repo may use them in a workflow_dispatch-only workflow whose jobs run only `if: ${{ !github.event.repository.private }}`.",
        );
      }
      if (/node-version:\s*(?:latest|node|\*)\s*$/.test(line))
        report.add(
          'CI_NODE',
          file,
          i + 1,
          'Node version is not pinned.',
          'Pin an exact Node.js version.',
        );
    });
  }
  for (const name of readdirSync(dir)) {
    const file = `.github/workflows/${name}`;
    for (const line of bunlessToolSteps(readFileSync(join(dir, name), 'utf8'))) {
      report.add(
        'CI_TOOLS',
        file,
        line,
        "The job's setup-ci-tools action runs on Bun, and this job doesn't install Bun.",
        "Download the tool's pinned build and check its checksum, as the template does.",
      );
    }
  }
  const check = existsSync(join(dir, 'check.yml'))
    ? readFileSync(join(dir, 'check.yml'), 'utf8')
    : '';
  // A public repo runs every job on GitHub-hosted Linux and never reaches the self-hosted runners.
  // Every job has to say where it runs; a job that calls another workflow can't count as hosted.
  const hostedOnly = isHostedOnly(check);
  const release = existsSync(join(dir, 'release.yml'))
    ? readFileSync(join(dir, 'release.yml'), 'utf8')
    : '';
  if (hostedOnly && (/self-hosted/.test(release) || PRIVATE_ACTIONS.test(release))) {
    report.add(
      'CI_RELEASE',
      '.github/workflows/release.yml',
      undefined,
      'A public repo releases on a self-hosted runner or with an action from a private repo.',
      'Run the release job on `ubuntu-24.04` with public actions only; gh is already there.',
    );
  }
  if (check && current().ci === 'hosted' && !hostedOnly) {
    report.add(
      'CI_PICKER',
      '.github/workflows/check.yml',
      undefined,
      "check.yml doesn't run every job on ubuntu-24.04, which hosted CI needs.",
      'Copy check.yml from the hosted CI template.',
    );
  } else if (check && !check.includes('/pick-runner@') && !hostedOnly) {
    report.add(
      'CI_PICKER',
      '.github/workflows/check.yml',
      undefined,
      'check.yml neither uses the runner picker nor runs every job on ubuntu-24.04.',
      'Copy the runner job from the template; a public repo runs every job on ubuntu-24.04 instead.',
    );
  }
}

/**
 * The 1-based lines where a job uses a setup-ci-tools action without an earlier setup-bun step
 * in the same job. That action starts its installer with `bun`, so without Bun the job fails.
 */
export function bunlessToolSteps(workflow: string): number[] {
  const lines = workflow.split('\n');
  const start = lines.findIndex((line) => /^jobs:\s*(#.*)?$/.test(line));
  if (start < 0) return [];
  const found: number[] = [];
  let jobIndent = -1;
  let hasBun = false;
  for (let i = start + 1; i < lines.length; i++) {
    const line = (lines[i] ?? '').replace(/(^|\s+)#.*$/, '');
    if (line.trim() === '') continue;
    const indent = line.length - line.trimStart().length;
    if (indent === 0) break;
    if (jobIndent < 0) jobIndent = indent;
    if (indent === jobIndent) hasBun = false;
    const uses = /uses:\s*(\S+)/.exec(line)?.[1] ?? '';
    if (uses.includes('/setup-bun@')) hasBun = true;
    if (uses.includes('/actions/setup-ci-tools@') && !hasBun) found.push(i + 1);
  }
  return found;
}

/** Every file under `dir`, relative to `root`, leaving out names `.gitignore` ignores. */
function filesUnder(root: string, dir: string, ignored: string[]): string[] {
  const path = join(root, dir);
  if (!existsSync(path)) return [];
  if (!lstatSync(path).isDirectory()) return [dir];
  return readdirSync(path)
    .filter((name) => name !== '.DS_Store' && !ignoredBy(ignored, name))
    .flatMap((name) => filesUnder(root, `${dir}/${name}`, ignored));
}

/**
 * A repo that lists itself carries its own install source, and its README installs from it. One
 * listed in the configured marketplace carries none while private (claude.ai can't read it); once
 * its CI is hosted-only it may also carry its own, and then that source is checked too.
 */
function checkInstallSource(root: string, id: string, repo: string, report: Report): void {
  const check = join(root, '.github', 'workflows', 'check.yml');
  const s = current();
  const org = s.org || '<owner>';
  const market = marketplaceName(id, s);
  // With no marketplace set, the plugin lists itself and must carry its own install source. One
  // listed elsewhere follows its CI mode: in hosted mode its own marketplace files are optional and
  // checked only when present; in sidecut mode a hosted-only check.yml marks a public repo, which
  // must carry its own, and any other repo is private and carries none.
  const hostedOnly = existsSync(check) && isHostedOnly(readFileSync(check, 'utf8'));
  const hasOwn = MARKETPLACES.some((file) => existsSync(join(root, file)));
  const isPublic = !s.marketplace || hostedOnly;
  const gitignore = readGitignore(root);
  const found = ['.claude-plugin', '.agents'].flatMap((dir) => filesUnder(root, dir, gitignore));
  const extra = found.filter((f) => !MARKETPLACES.includes(f));
  for (const file of extra)
    report.add(
      'REPO_MARKETPLACE',
      file,
      undefined,
      `"${file}" isn't part of the repo layout; the root .claude-plugin/ and .agents/ hold only a public repo's marketplace files.`,
      'Move it into the plugin, or remove it.',
    );
  if (s.marketplace && s.ci === 'hosted' && !hasOwn) return;
  if (!isPublic) {
    for (const file of found.filter((f) => MARKETPLACES.includes(f)))
      report.add(
        'REPO_MARKETPLACE',
        file,
        undefined,
        'A private repo has its own marketplace.',
        `List the plugin from the ${market} marketplace only; a public repo, whose jobs all run on ubuntu-24.04, keeps one.`,
      );
    return;
  }
  const [claudeFile, codexFile] = MARKETPLACES as [string, string];
  const how = "Write it as the house style's Install source section shows.";
  for (const file of MARKETPLACES) {
    if (!existsSync(join(root, file)))
      report.add(
        'REPO_MARKETPLACE',
        file,
        undefined,
        s.marketplace
          ? `A public repo has no ${file}, so only people with access to the ${market} marketplace can install it.`
          : `There is no ${file}, so nobody can add this repo as a marketplace.`,
        how,
      );
  }
  type Entry = { name?: unknown; source?: unknown };
  const only = (file: string, source: (entry: Entry) => boolean) => {
    if (!existsSync(join(root, file))) return;
    const marketplace = readJson(join(root, file));
    const plugins = marketplace.plugins as Entry[] | undefined;
    const ok =
      marketplace.name === id &&
      Array.isArray(plugins) &&
      plugins.length === 1 &&
      plugins[0]?.name === id &&
      source(plugins[0]);
    if (!ok)
      report.add(
        'REPO_MARKETPLACE',
        file,
        undefined,
        `${file} doesn't list only plugins/${id} under the marketplace name ${id}.`,
        how,
      );
  };
  const path = `./plugins/${id}`;
  only(claudeFile, (entry) => entry.source === path);
  only(codexFile, (entry) => {
    const source = entry.source as { source?: unknown; path?: unknown } | undefined;
    return source?.source === 'local' && source.path === path;
  });

  const readme = existsSync(join(root, 'README.md'))
    ? readFileSync(join(root, 'README.md'), 'utf8')
    : '';
  const install = /\n## Install\n([\s\S]*?)(?=\n## |$)/.exec(readme)?.[1] ?? '';
  const add = `marketplace add ${org}/${repo}`;
  const named = new Set(
    [...install.matchAll(/plugin (?:install|add) [\w.-]+@([\w.-]+)/g)].map((m) => m[1]),
  );
  const added = new Set(
    [...install.matchAll(/plugin marketplace add (\S+)/g)].map((m) => m[1]?.replace(/`$/, '')),
  );
  for (const source of added) {
    if (source !== `${org}/${repo}`)
      report.add(
        'README_INSTALL',
        'README.md',
        undefined,
        `The Install section adds the marketplace ${source}, which isn't this repo.`,
        `Add \`${org}/${repo}\` instead.`,
      );
  }
  for (const marketplace of named) {
    if (marketplace !== id)
      report.add(
        'README_INSTALL',
        'README.md',
        undefined,
        `The Install section installs from ${marketplace}, a marketplace this public repo doesn't provide.`,
        `Install ${id}@${id} after \`/plugin ${add}\` in Claude Code and \`codex plugin ${add}\` in Codex.`,
      );
  }
  const steps = [
    `/plugin ${add}`,
    `/plugin install ${id}@${id}`,
    `codex plugin ${add}`,
    `codex plugin add ${id}@${id}`,
  ];
  const lines = new Set(install.split('\n').map((line) => line.replace(/\s+#.*$/, '').trim()));
  const missing = steps.filter((step) => !lines.has(step));
  if (missing.length > 0)
    report.add(
      'README_INSTALL',
      'README.md',
      undefined,
      `The Install section is missing ${missing.map((step) => `\`${step}\``).join(', ')}.`,
      "Use the public install steps from the house style's Install source section.",
    );
}

/** The sidecut profile's merge gate: Solo's `required_checks` has to include the check job. */
function checkSolo(root: string, report: Report): void {
  if (current().workflow !== 'solo') return;
  const file = soloSettings(root);
  if (!file) {
    report.add(
      'SOLO_REQUIRED',
      SOLO_FILE,
      undefined,
      `There is no ${SOLO_FILE} (or ${SOLO_LEGACY_FILE}, before Solo 0.49.0), which the repo's workflow reads.`,
      SOLO_SETUP,
    );
    return;
  }
  checkSoloSettings(root, report);
  const required = requiredChecks(readFileSync(join(root, file), 'utf8'));
  if (!required.includes('check')) {
    report.add(
      'SOLO_REQUIRED',
      file,
      undefined,
      '`required_checks` does not include "check".',
      'Add "check" to required_checks.',
    );
  }
  const runs = workflowChecks(root);
  if (runs === null) return;
  for (const name of required.filter((name) => !runs(name)))
    report.add(
      'SOLO_REQUIRED',
      file,
      undefined,
      `\`required_checks\` lists "${name}", but no job in .github/workflows/ reports a check by that name, so the merge gate waits for one that never runs.`,
      'Remove it from required_checks, or add the job. A check another service reports goes under the keep list in package.json with its source.',
    );
}

/** The names in Solo's top-level `required_checks`, read as TOML; none when it isn't TOML. */
export function requiredChecks(toml: string): string[] {
  try {
    const value = (parse(toml) as { required_checks?: unknown }).required_checks;
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * Whether a check name is one some workflow job reports: its `name:`, or its id when it has none,
 * which GitHub extends with ` (<matrix values>)` and, for a called workflow, ` / <its job>`. Null
 * when the repo has no workflows to read.
 */
function workflowChecks(root: string): ((name: string) => boolean) | null {
  const dir = join(root, '.github', 'workflows');
  if (!existsSync(dir)) return null;
  const names = readdirSync(dir)
    .filter((file) => /\.ya?ml$/.test(file))
    .flatMap((file) => jobsOf(readFileSync(join(dir, file), 'utf8')))
    .map((job) => job.title ?? job.name);
  // An expression in a name can become anything, so it matches any text in its place.
  const patterns = names.map(
    (name) =>
      new RegExp(
        `^${name
          .split(/\$\{\{[^}]*\}\}/)
          .map(escapeRegExp)
          .join('.*')}(?: \\(.*\\)| / .*)?$`,
      ),
  );
  return (check) => patterns.some((pattern) => pattern.test(check));
}

/** The repo's own facts sync and the checker share. */
export type Identity = {
  plugins: string[];
  /** The one plugin the repo exists to ship, or null when it only holds plugins. */
  id: string | null;
  /**
   * The repo's only plugin, whether or not the repo exists to ship it. When `id` is null this is a
   * plugin that sits beside other work, and sync keeps it and the repo files that already follow
   * the template.
   */
  plugin: string | null;
  /** The GitHub repo name from the plugin's manifest. */
  repo: string;
  /** What gets checked, and why. */
  scope: string;
  keep: Record<string, string>;
};

function readJson(path: string): Record<string, unknown> {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
  } catch {
    // A missing or broken file is reported by the checks that read it.
    return {};
  }
}

/**
 * A repo exists to ship its plugin when it holds one plugin whose manifest points at a repo of the
 * settings' owner named after the plugin. A repo that kept its older name, the plugin id without the prefix,
 * counts too when its package is named after the plugin. Any other repo, such as an app that ships a
 * plugin next to its own code, gets the plugin checks only, whatever its package is called.
 */
export function identify(root: string): Identity {
  const pluginsDir = join(root, 'plugins');
  const plugins = existsSync(pluginsDir)
    ? readdirSync(pluginsDir).filter((n) => n !== '.DS_Store')
    : [];
  const only = plugins.length === 1 ? (plugins[0] ?? '') : '';
  const manifest = readJson(join(pluginsDir, only, '.claude-plugin', 'plugin.json'));
  const pkg = existsSync(join(root, 'package.json'))
    ? readJson(join(root, 'package.json'))
    : readJson(join(root, 'web', 'package.json'));
  const settings = repoSettings(root);
  const owner = settings.org ? escapeRegExp(settings.org) : '[\\w.-]+';
  const repo =
    new RegExp(`^https:\\/\\/github\\.com\\/${owner}\\/([\\w.-]+)$`).exec(
      String(manifest.repository ?? ''),
    )?.[1] ?? '';
  const keep = packageConfig(pkg).keep ?? {};
  const olderName =
    Boolean(settings.prefix) && only === `${settings.prefix}${repo}` && pkg.name === only;
  const renamed = pkg.name === only && Object.hasOwn(keep, 'REPO_PLUGIN_ID');
  if (only && repo && (repo === only || olderName || renamed))
    return {
      plugins,
      id: only,
      plugin: only,
      repo,
      scope: `Checked the whole repo for ${only}.`,
      keep,
    };
  const scope = !only
    ? `Checked ${plugins.length} plugins only: the repo holds ${plugins.length === 0 ? 'none' : 'more than one'}.`
    : `Checked the plugin only: its manifest points at ${repo || `no ${settings.org || 'GitHub'} repo`}, not a repo that exists only for ${only}.`;
  return { plugins, id: null, plugin: only || null, repo, scope, keep };
}

/** What sync would change, as REPO_SYNC problems. */
function reportSync(
  root: string,
  vars: { id: string; repo: string; scope: 'whole' | 'beside' },
  report: Report,
): void {
  // Kept files still get a REPO_SYNC problem here, so applyKeep can tell a stale keep from a live one.
  for (const change of planSync(root, { ...vars, version: ownVersion })) {
    // The plugin check already names these under their own rule.
    if (change.code) continue;
    report.add(
      'REPO_SYNC',
      change.file,
      undefined,
      change.what,
      'Run `npm exec --no -- sidecut-sync`. If this repo got it right, change the template in sidecut-agentskills instead.',
    );
  }
}

/** The plugin files a repo in the old layout keeps at its root, each of which moves under plugins/<plugin-id>/. */
const ROOT_PLUGIN_PARTS = [
  '.claude-plugin/plugin.json',
  '.codex-plugin/plugin.json',
  '.antigravity-plugin/plugin.json',
  '.mcp.json',
  'mcp.json',
  'skills/',
  'hooks/',
  'agents/',
  'references/',
  'assets/',
];

/** A plugin whose manifest is at the repo root, as REPO_NO_PLUGINS with the move that fixes it. */
function reportRootPlugin(root: string, manifest: string, report: Report): void {
  const name = String(readJson(join(root, manifest)).name ?? '');
  const id = /^[a-z0-9][a-z0-9-]*$/.test(name) ? name : '<plugin-id>';
  const parts = ROOT_PLUGIN_PARTS.filter((part) => existsSync(join(root, part)));
  const also = [
    existsSync(join(root, 'server')) ? "the server's source into src/server/" : '',
    existsSync(join(root, 'commands')) ? 'each command into a skill' : '',
  ].filter(Boolean);
  report.add(
    'REPO_NO_PLUGINS',
    manifest,
    undefined,
    `The plugin's manifest is ${manifest}, at the repo root, and there is no plugins/ folder: the layout from before plugins/<plugin-id>/, so the plugin and the repo files the template keeps aren't checked.`,
    `Move the plugin into plugins/${id}/ (${parts.map((part) => `\`${part}\``).join(', ')})${
      also.length ? `, ${also.join(' and ')}` : ''
    }, then run \`npm exec --no -- sidecut-sync --fix\` for the files sync writes and check again. agentskills-rebuild makes the whole move and proves nothing was lost.`,
  );
}

/** Advises when `biome.json`'s `$schema` lags or differs from the `@biomejs/biome` pin. */
function checkBiomeSchema(root: string, report: Report): void {
  const mismatch = biomeSchemaMismatch(root);
  if (!mismatch) return;
  report.add(
    'BIOME_SCHEMA',
    'biome.json',
    mismatch.line,
    `biome.json points to schema ${mismatch.schema}, while package.json pins @biomejs/biome ${mismatch.want}.`,
    'Run `npm exec --no -- sidecut-sync` or `npx @biomejs/biome migrate --write`.',
    {
      what: `Align biome.json $schema with @biomejs/biome ${mismatch.want}.`,
      apply: (text) => replaceBiomeSchema(text, mismatch.want),
    },
  );
}

export type CheckOptions = {
  /** Only the fast exact rules over the repo's text and shape, for the pre-push guard. */
  fast?: boolean;
};

/** Runs every house-style check that applies to the repo at `root`, whatever its kind. */
export function checkRepo(root: string, report: Report, options: CheckOptions = {}): void {
  useSettings(repoSettings(root));
  const pluginsDir = join(root, 'plugins');
  const { plugins, id: only, plugin, repo: repoName, scope, keep } = identify(root);
  const fleet = readFleet(root);
  const { kind, how } = repoKind(root, fleet, Boolean(only), report);
  const said = {
    declared: 'declared in package.json',
    listed: "from the fleet's repo index",
    inferred: 'guessed from its files',
  }[how];
  if (kind !== 'plugin' || options.fast) {
    report.scope = `Checked the whole repo as ${/^[aeiou]/.test(kind) ? 'an' : 'a'} ${kind} repo (${said})${
      plugins.length && !options.fast ? `, with ${plugins.join(', ')}` : ''
    }${options.fast ? ', fast rules only' : ''}.`;
    if (!options.fast) {
      for (const id of plugins) checkPlugin(join(pluginsDir, id), root, report, null);
      if (plugin)
        reportSync(root, { id: plugin, repo: repoName, scope: only ? 'whole' : 'beside' }, report);
      checkTestGitEnv(root, report);
      checkWindows(root, report);
    }
    if (kind !== 'plugin') checkShape(root, kind, report);
    else checkDocSet(root, kind, report);
    checkSkillDocs(root, report);
    checkDocs(root, kind, fleet, report);
    checkModelIds(root, report);
    checkBiomeSchema(root, report);
    report.applyKeep(keep);
    return;
  }
  const rootManifest = rootPluginManifest(root);
  if (rootManifest) {
    report.scope = `Checked the whole repo as a plugin repo (${said}): its plugin is at the repo root, in the layout from before plugins/<plugin-id>/.`;
    reportRootPlugin(root, rootManifest, report);
    checkDocSet(root, kind, report);
    checkSkillDocs(root, report);
    checkDocs(root, kind, fleet, report);
    checkModelIds(root, report);
    checkBiomeSchema(root, report);
    report.applyKeep(keep);
    return;
  }
  if (!existsSync(pluginsDir)) {
    report.add(
      'REPO_NO_PLUGINS',
      'plugins',
      undefined,
      'There is no plugins/ folder.',
      'Put the plugin in plugins/<plugin-id>/.',
    );
    return;
  }
  report.scope = scope;
  if (!only) {
    for (const id of plugins) checkPlugin(join(pluginsDir, id), root, report, null);
    // A plugin beside other work still keeps the repo files it shares with the template current.
    if (plugin) reportSync(root, { id: plugin, repo: repoName, scope: 'beside' }, report);
    checkTestGitEnv(root, report);
    checkWindows(root, report);
    checkDocSet(root, kind, report);
    checkSkillDocs(root, report);
    checkDocs(root, kind, fleet, report);
    checkModelIds(root, report);
    checkBiomeSchema(root, report);
    report.applyKeep(keep);
    return;
  }
  const id = only;
  const pluginDir = join(pluginsDir, id);
  if (repoName !== id && id !== `${current().prefix}${repoName}`)
    report.add(
      'REPO_PLUGIN_ID',
      'package.json',
      undefined,
      `Plugin ${id} retains the repository name ${repoName}.`,
      'Keep REPO_PLUGIN_ID with the reason for retaining the repository name.',
    );
  const { version } = checkPlugin(pluginDir, root, report, repoName);
  checkTopLevel(root, report);
  checkLicense(root, report);
  const scripts = checkPackage(root, id, version, report);
  checkCheckerVersion(root, report);
  checkAgents(root, id, scripts, report);
  checkCi(root, report);
  checkInstallSource(root, id, repoName, report);
  checkSolo(root, report);
  for (const name of ['README.md', 'LICENSE', 'CHANGELOG.md']) {
    const a = join(root, name);
    const b = join(pluginDir, name);
    if (existsSync(a) && existsSync(b) && readFileSync(a, 'utf8') !== readFileSync(b, 'utf8')) {
      report.add(
        'REPO_COPY',
        name,
        undefined,
        `${name} differs from plugins/${id}/${name}.`,
        'Keep the two copies identical.',
      );
    }
  }
  reportSync(root, { id, repo: repoName, scope: 'whole' }, report);
  checkTestGitEnv(root, report);
  checkWindows(root, report);
  const security = join(root, 'SECURITY.md');
  if (existsSync(security)) {
    const text = readFileSync(security, 'utf8');
    checkMarkdown(parseMarkdown(security, text), text, root, report);
  }
  checkDocSet(root, kind, report);
  checkSkillDocs(root, report);
  checkDocs(root, kind, fleet, report);
  checkModelIds(root, report);
  checkBiomeSchema(root, report);
  report.applyKeep(keep);
}
