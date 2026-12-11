import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { Report } from '../src/server/check/core/report.ts';
import {
  applySync,
  installCommand,
  lockfileOf,
  mergeBlocks,
  newer,
  planSync,
  usesBun,
} from '../src/server/check/core/sync.ts';
import { applyLayout, namesOldLayout, planLayout } from '../src/server/check/plugin/layout.ts';
import { checkRepo } from '../src/server/check/repo/repo.ts';
import { pluginStarterEvals } from '../src/server/eval-examples.ts';
import { ownVersion, scaffoldPlugin } from '../src/server/scaffold.ts';

const ID = 'sidecut-demo';
const vars = { id: ID, repo: ID, version: ownVersion };
const scratch: string[] = [];
let base = '';

beforeAll(() => {
  base = mkdtempSync(join(tmpdir(), 'sidecut-sync-base-'));
  scratch.push(base);
  scaffoldPlugin(
    {
      id: ID,
      description: 'Shows how a Sidecut plugin is put together.',
      longDescription:
        'A small example plugin with one skill and one MCP tool. It exists to test sync.',
      keywords: ['example', 'template', 'mcp'],
      date: '2026-11-13',
      checkerSource: 'file:../sidecut-agentskills',
      settings: { profile: 'sidecut' },
    },
    base,
  );
});

afterAll(() => {
  for (const dir of scratch) rmSync(dir, { recursive: true, force: true });
});

function copy(): string {
  const root = mkdtempSync(join(tmpdir(), 'sidecut-sync-'));
  scratch.push(root);
  cpSync(base, root, { recursive: true });
  return root;
}
const read = (root: string, path: string) => readFileSync(join(root, path), 'utf8');
const write = (root: string, path: string, text: string) => writeFileSync(join(root, path), text);
type Pkg = {
  scripts: Record<string, string>;
  devDependencies: Record<string, string>;
  [key: string]: unknown;
};
const pkg = (root: string, change: (v: Pkg) => void) => {
  const value = JSON.parse(read(root, 'package.json'));
  change(value);
  write(root, 'package.json', `${JSON.stringify(value, null, 2)}\n`);
};
const files = (root: string) => planSync(root, vars).map((c) => c.file);

// A plugin made before 2.25.0 calls its status skill demo-check-status; its starter evals keep that name.
const oldCase = 'evals/demo-check-status-trigger';
const oldPrompt = `${oldCase}/prompt.md`;
const oldGrader = `${oldCase}/graders/skill-fired.md`;
const legacyStarter = pluginStarterEvals(ID, 'demo', 'Sidecut Demo', 'demo-check-status').get(
  'demo-check-status-trigger',
);

function legacyStatusCase(root: string): void {
  rmSync(join(root, 'evals/demo-status-trigger'), { recursive: true });
  mkdirSync(join(root, `${oldCase}/graders`), { recursive: true });
  write(
    root,
    oldPrompt,
    [
      '---',
      'tags: [trigger]',
      'runs: 1',
      'max_turns: 6',
      'allowed_tools: [Read, Glob, Grep, Skill]',
      '---',
      'Is Sidecut Demo working? Check its server.',
      '',
    ].join('\n'),
  );
  write(
    root,
    oldGrader,
    [
      '---',
      'type: tool_used',
      'tool: Skill',
      'input_match: "sidecut-demo:demo-check-status"',
      'min: 1',
      'arm: with-only',
      '---',
      '',
    ].join('\n'),
  );
}

test('a freshly generated repo has nothing to sync', () => {
  expect(planSync(base, vars)).toEqual([]);
});

test('a changed owned file goes back to the Sidecut copy', () => {
  const root = copy();
  write(root, 'scripts/release.ts', '// mine\n');
  expect(files(root)).toEqual(['scripts/release.ts']);
  applySync(root, planSync(root, vars));
  expect(planSync(root, vars)).toEqual([]);
});

test('sync restores the packaged user-input guide from its source', () => {
  const root = copy();
  const guide = `plugins/${ID}/references/user-input.md`;
  rmSync(join(root, guide));
  expect(files(root)).toEqual([guide]);
  applySync(root, planSync(root, vars));
  expect(read(root, guide)).toBe(read(base, guide));
});

test('a plugin with the visual-reports guide gets its build guide and the shared copies', () => {
  const root = copy();
  const plugin = `plugins/${ID}`;
  const shared = join(import.meta.dirname, '../plugins/sidecut-agentskills');
  const homes = {
    'visual-reports.md': 'references/visual-reports.md',
    'visual-report-build.md': 'assets/visual-report/visual-report-build.md',
    'visual-report.css': 'assets/visual-report/visual-report.css',
  };
  mkdirSync(join(root, plugin, 'assets', 'visual-report'), { recursive: true });
  write(root, `${plugin}/${homes['visual-reports.md']}`, '# Visual reports\n\nAn older copy.\n');
  write(root, `${plugin}/${homes['visual-report.css']}`, ':root {}\n');
  expect(files(root).sort()).toEqual(
    Object.values(homes)
      .map((h) => `${plugin}/${h}`)
      .sort(),
  );
  applySync(root, planSync(root, vars));
  for (const home of Object.values(homes))
    expect(read(root, `${plugin}/${home}`), home).toBe(readFileSync(join(shared, home), 'utf8'));
  expect(planSync(root, vars)).toEqual([]);
});

test('a plugin without the visual-reports guide gets no build guide', () => {
  const root = copy();
  expect(existsSync(join(root, `plugins/${ID}/references/visual-reports.md`))).toBe(false);
  expect(files(root)).not.toContain(`plugins/${ID}/assets/visual-report/visual-report-build.md`);
});

test('sync moves the guide from its old name and points the skills at the new one', () => {
  const root = copy();
  const guide = `plugins/${ID}/references/user-input.md`;
  const old = `plugins/${ID}/server/data/owner-input.md`;
  const skills = readdirSync(join(root, `plugins/${ID}/skills`));
  const skill = `plugins/${ID}/skills/${skills[0]}/SKILL.md`;
  mkdirSync(join(root, `plugins/${ID}/server/data`), { recursive: true });
  write(root, old, read(root, guide));
  rmSync(join(root, guide));
  write(root, skill, `${read(root, skill)}\nFollow \`server/data/owner-input.md\`.\n`);
  applySync(root, planSync(root, vars));
  expect(existsSync(join(root, old))).toBe(false);
  expect(read(root, guide)).toBe(read(base, guide));
  expect(read(root, skill)).toContain('Follow `references/user-input.md`.');
  expect(read(root, skill)).not.toContain('owner-input.md');
  expect(planSync(root, vars)).toEqual([]);
});

test("a block is rewritten and the repo's own lines around it stay", () => {
  const root = copy();
  write(root, '.gitignore', `${read(root, '.gitignore').replace('*.log\n', '')}dist/\n`);
  applySync(root, planSync(root, vars));
  const text = read(root, '.gitignore');
  expect(text).toContain('*.log\n');
  expect(text.endsWith('# sidecut:end house-style\ndist/\n')).toBe(true);
});

test('adopting a block replaces the lines it covers instead of repeating them', () => {
  const template =
    '# Security\n\n<!-- sidecut:start a -->\n\n## Report\n\nTell us.\n\n<!-- sidecut:end a -->\n\n## Runs\n';
  const before = '# Security\n\n## Report\n\nTell us.\n\n## Runs\n\nA server.\n';
  expect(mergeBlocks(before, template, 'SECURITY.md')).toEqual({
    text: '# Security\n\n<!-- sidecut:start a -->\n\n## Report\n\nTell us.\n\n<!-- sidecut:end a -->\n\n## Runs\n\nA server.\n',
  });
  const ignore = '# sidecut:start a\nnode_modules/\n.env*\n# sidecut:end a\n';
  expect(mergeBlocks('node_modules/\ndist/\n\n# Secrets\n.env*\n', ignore, '.gitignore')).toEqual({
    text: '# sidecut:start a\nnode_modules/\n.env*\n# sidecut:end a\ndist/\n\n# Secrets\n',
  });
});

test('shared tool versions only go up, and the checker pin follows this version', () => {
  const root = copy();
  pkg(root, (v) => {
    v.devDependencies['@biomejs/biome'] = '2.0.0';
    v.devDependencies.typescript = '99.0.0';
    v.devDependencies['sidecut-agentskills'] = 'github:SidecutStudio/sidecut-agentskills#v0.1.0';
  });
  applySync(root, planSync(root, vars));
  const dev = JSON.parse(read(root, 'package.json')).devDependencies;
  expect(dev['@biomejs/biome']).not.toBe('2.0.0');
  expect(dev.typescript).toBe('99.0.0');
  expect(dev['sidecut-agentskills']).toBe(
    `github:SidecutStudio/sidecut-agentskills#v${ownVersion}`,
  );
  const schema = JSON.parse(read(root, 'biome.json')).$schema;
  expect(schema).toBe(`https://biomejs.dev/schemas/${dev['@biomejs/biome']}/schema.json`);
});

test('biome.json $schema aligns with an upgraded @biomejs/biome pin in package.json', () => {
  const root = copy();
  pkg(root, (v) => {
    v.devDependencies['@biomejs/biome'] = '2.9.9';
  });
  const changes = planSync(root, vars);
  expect(changes.map((c) => `${c.file}:${c.code ?? ''}`)).toContain('biome.json:BIOME_SCHEMA');
  applySync(root, changes);
  expect(JSON.parse(read(root, 'biome.json')).$schema).toBe(
    'https://biomejs.dev/schemas/2.9.9/schema.json',
  );
  expect(planSync(root, vars)).toEqual([]);
});

test('a local checker source is left alone', () => {
  expect(files(base)).not.toContain('package.json');
});

test('versions compare by number', () => {
  expect(newer('0.10.0', '0.9.9')).toBe(true);
  expect(newer('1.0.0', '1.0.0')).toBe(false);
  expect(newer('main', '1.0.0')).toBe(false);
});

test('sidecut.keep skips a file in sync and lists it as kept in the checker', () => {
  const root = copy();
  write(root, 'scripts/release.ts', '// mine\n');
  pkg(root, (v) => Object.assign(v, { sidecut: { keep: { 'scripts/release.ts': 'Testing.' } } }));
  expect(planSync(root, vars, (file) => file === 'scripts/release.ts')).toEqual([]);
  const report = new Report();
  checkRepo(root, report);
  expect(report.problems.map((p) => p.code)).not.toContain('REPO_SYNC');
  expect(report.kept.map((p) => `${p.code} ${p.file} ${p.reason}`)).toEqual([
    'REPO_SYNC scripts/release.ts Testing.',
  ]);
});

test('a keep that covers nothing, or has no reason, is a problem', () => {
  const root = copy();
  pkg(root, (v) =>
    Object.assign(v, { sidecut: { keep: { 'scripts/release.ts': 'Old.', NOTES: '' } } }),
  );
  const report = new Report();
  checkRepo(root, report);
  expect(
    report.problems
      .map((p) => p.code)
      .filter((c) => c.startsWith('KEEP_'))
      .sort(),
  ).toEqual(['KEEP_REASON', 'KEEP_UNUSED']);
});

test('a check script may add its own steps around the standard ones', () => {
  const root = copy();
  pkg(root, (v) => {
    v.scripts.check = `${v.scripts.check} && node scripts/extra.ts`;
    v.scripts.build = `${v.scripts.build} && node scripts/extra.ts`;
  });
  const report = new Report();
  checkRepo(root, report);
  const codes = report.problems.map((p) => p.code);
  expect(codes).not.toContain('REPO_CHECK_SCRIPT');
  expect(codes).not.toContain('REPO_BUILD_SCRIPT');
});

test('the checker says what it checked', () => {
  const report = new Report();
  checkRepo(base, report);
  expect(report.scope).toBe(`Checked the whole repo for ${ID}.`);
});

// tests/setup.ts already cleared inherited GIT_* variables and set the quiet Git config.
const cleanEnv = process.env;
const git = (root: string, ...args: string[]) =>
  spawnSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...args], {
    cwd: root,
    env: cleanEnv,
  });
const cli = (root: string, ...args: string[]) =>
  spawnSync(
    process.execPath,
    [join(import.meta.dirname, '..', 'scripts', 'sync.ts'), root, ...args],
    {
      encoding: 'utf8',
    },
  );

test('sidecut-sync --check lists the change, refuses uncommitted work, then syncs', () => {
  const root = copy();
  git(root, 'init', '-q');
  write(root, 'CLAUDE.md', 'Read AGENTS.md.\n');
  const check = cli(root, '--check');
  expect(check.status).toBe(1);
  expect(check.stdout).toContain('Would change CLAUDE.md');
  const dirty = cli(root);
  expect(dirty.status).toBe(1);
  expect(dirty.stderr).toContain('uncommitted changes');
  expect(read(root, 'CLAUDE.md')).toBe('Read AGENTS.md.\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'base');
  expect(cli(root).status).toBe(0);
  expect(read(root, 'CLAUDE.md')).toBe('@AGENTS.md\n');
});

test('checker and sync agree on the untouched starter update and protect dirty files', () => {
  const root = copy();
  legacyStatusCase(root);
  const report = new Report();
  checkRepo(root, report);
  expect(
    report.problems.filter(({ code }) => code === 'REPO_SYNC').map(({ file }) => file),
  ).toEqual([oldPrompt, oldGrader]);
  git(root, 'init', '-q');
  expect(cli(root, '--check').stdout).toContain('Would change ' + oldPrompt);
  expect(cli(root).stderr).toContain('uncommitted changes');
  expect(read(root, oldPrompt)).toContain('Is Sidecut Demo working?');
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'old starter');
  expect(cli(root).status).toBe(0);
  expect(read(root, oldPrompt)).toBe(legacyStarter?.get('prompt.md'));
  expect(read(root, oldGrader)).toBe(legacyStarter?.get('graders/skill-fired.md'));
  expect(read(root, oldGrader)).toContain('sidecut-demo:demo-check-status');
  expect(planSync(root, vars)).toEqual([]);
});

test('sync skips stamped, customized and kept starter cases', () => {
  const root = copy();
  legacyStatusCase(root);
  const kept = (file: string) => file === oldGrader;
  const partial = planSync(root, vars, kept);
  expect(partial.map(({ file }) => file)).toEqual([oldPrompt]);
  applySync(root, partial);
  expect(planSync(root, vars, kept)).toEqual([]);
  expect(files(root)).toEqual([oldGrader]);
  write(root, 'evals-source.json', '{}\n');
  expect(planSync(root, vars)).toEqual([]);
  rmSync(join(root, 'evals-source.json'));
  write(root, oldGrader, read(root, oldGrader).replace('min: 1', 'min: 2'));
  expect(planSync(root, vars)).toEqual([]);
});

test('sidecut-sync refuses a folder that is not a git repo', () => {
  const root = copy();
  write(root, 'CLAUDE.md', 'Read AGENTS.md.\n');
  expect(cli(root).stderr).toContain('not a git repo');
  expect(read(root, 'CLAUDE.md')).toBe('Read AGENTS.md.\n');
});

test('a folder, code or "CODE file" keep protects files from sync too', () => {
  for (const key of ['scripts', 'REPO_SYNC', 'REPO_SYNC scripts/release.ts']) {
    const root = copy();
    write(root, 'scripts/release.ts', '// mine\n');
    pkg(root, (v) => Object.assign(v, { sidecut: { keep: { [key]: 'Mine.' } } }));
    git(root, 'init', '-q');
    git(root, 'add', '-A');
    git(root, 'commit', '-qm', 'base');
    cli(root);
    expect(read(root, 'scripts/release.ts')).toBe('// mine\n');
  }
});

test('a .gitignore with negations keeps every line, so what it ignores does not change', () => {
  const ignore = '# sidecut:start a\n*.log\n# sidecut:end a\n';
  const result = mergeBlocks('dist/\n!keep.log\n*.log\n', ignore, '.gitignore');
  expect(result).toEqual({
    text: '# sidecut:start a\n*.log\n# sidecut:end a\ndist/\n!keep.log\n*.log\n',
  });
});

test('adoption leaves fenced examples alone, keeps CRLF, and goes under the title', () => {
  const template = '# Title\n\n<!-- sidecut:start a -->\n- Shared rule.\n<!-- sidecut:end a -->\n';
  const before = '# Security Policy\r\n\r\n```text\r\n- Shared rule.\r\n```\r\n- Shared rule.\r\n';
  const result = mergeBlocks(before, template, 'SECURITY.md');
  expect(result).toEqual({
    text: '# Security Policy\r\n\r\n<!-- sidecut:start a -->\r\n- Shared rule.\r\n<!-- sidecut:end a -->\r\n\r\n```text\r\n- Shared rule.\r\n```\r\n',
  });
});

test('broken markers are left for a person to fix', () => {
  const template = '<!-- sidecut:start a -->\nx\n<!-- sidecut:end a -->\n';
  for (const before of [
    '<!-- sidecut:start a -->\nold\n',
    '<!-- sidecut:start a -->\n<!-- sidecut:start a -->\nold\n<!-- sidecut:end a -->\n',
    'old\n<!-- sidecut:end a -->\n',
  ])
    expect('error' in mergeBlocks(before, template, 'AGENTS.md')).toBe(true);
  const root = copy();
  write(root, 'AGENTS.md', `${read(root, 'AGENTS.md')}<!-- sidecut:start house-style -->\n`);
  const plan = planSync(root, vars);
  expect(plan.map((c) => [c.file, c.next])).toEqual([['AGENTS.md', null]]);
});

test('package.json keeps its own indentation', () => {
  const root = copy();
  const value = JSON.parse(read(root, 'package.json'));
  value.devDependencies['@biomejs/biome'] = '2.0.0';
  write(root, 'package.json', `${JSON.stringify(value, null, '\t')}\n`);
  const [change] = planSync(root, vars);
  expect(change?.next?.startsWith('{\n\t"name"')).toBe(true);
});

const P = `plugins/${ID}`;
const ANTIGRAVITY = [
  `${P}/.antigravity-plugin/plugin.json`,
  `${P}/mcp_config.json`,
  `${P}/hooks.json`,
];
const HOOK = `${P}/hooks/post-tool-use-skill-log.mjs`;

test('a plugin made before Antigravity support gets its files and the new usage log hook', () => {
  const root = copy();
  for (const file of ANTIGRAVITY) rmSync(join(root, file));
  write(root, HOOK, read(root, HOOK).replace('antigravity', 'old'));
  expect(files(root).sort()).toEqual([...ANTIGRAVITY, HOOK].sort());
  expect(applySync(root, planSync(root, vars))).toEqual([]);
  expect(planSync(root, vars)).toEqual([]);
  expect(JSON.parse(read(root, `${P}/mcp_config.json`))).toEqual({
    mcpServers: { demo: { command: 'node', args: ['${PLUGIN_ROOT}/scripts/server.mjs'] } },
  });
  const manifest = JSON.parse(read(root, `${P}/.antigravity-plugin/plugin.json`));
  const claude = JSON.parse(read(root, `${P}/.claude-plugin/plugin.json`));
  expect(manifest.version).toBe(claude.version);
  expect(manifest.name).toBe(ID);
  // Written the way Biome would format it, so a synced repo passes `npm run check` as it is.
  const biome = join(
    import.meta.dirname,
    '..',
    'node_modules',
    '@biomejs',
    'biome',
    'bin',
    'biome',
  );
  const format = spawnSync(process.execPath, [biome, 'format', ...ANTIGRAVITY], {
    cwd: root,
    encoding: 'utf8',
  });
  expect(format.status, format.stdout + format.stderr).toBe(0);
});

test("Antigravity's MCP config follows .mcp.json, and goes when it goes", () => {
  const root = copy();
  for (const file of [`${P}/.mcp.json`, `${P}/mcp.json`])
    write(
      root,
      file,
      JSON.stringify({ mcpServers: { demo: { type: 'http', url: 'https://example.com/mcp' } } }),
    );
  applySync(root, planSync(root, vars));
  expect(JSON.parse(read(root, `${P}/mcp_config.json`))).toEqual({
    mcpServers: { demo: { url: 'https://example.com/mcp' } },
  });
  rmSync(join(root, `${P}/.mcp.json`));
  expect(files(root)).toContain(`${P}/mcp_config.json`);
  applySync(root, planSync(root, vars));
  expect(existsSync(join(root, `${P}/mcp_config.json`))).toBe(false);
});

test('Antigravity runs the hooks its hooks.json names, written from the Claude Code ones', () => {
  const root = copy();
  const handler = (script: string, timeout = 5) => ({
    type: 'command',
    command: 'node',
    args: [`\${CLAUDE_PLUGIN_ROOT}/hooks/${script}`],
    timeout,
  });
  const claude = JSON.parse(read(root, `${P}/hooks/hooks.json`));
  Object.assign(claude.hooks, {
    PreToolUse: [
      { matcher: 'Bash', hooks: [handler('pre-tool-use-guard.mjs')] },
      { matcher: 'Edit|Write', hooks: [handler('pre-tool-use-edits.mjs')] },
      { matcher: 'mcp__demo__run', hooks: [handler('pre-tool-use-mcp.mjs')] },
      { matcher: 'Bash', hooks: [handler('pre-tool-use-unpicked.mjs')] },
      {
        matcher: 'Bash',
        hooks: [{ ...handler('pre-tool-use-flagged.mjs'), args: ['--strict', 'hooks/x.mjs'] }],
      },
      { matcher: 'Bash', hooks: [handler('pre-tool-use-skill-log.mjs')] },
    ],
    SessionStart: [{ matcher: 'startup', hooks: [handler('session-start-narrow.mjs')] }],
    UserPromptSubmit: [{ hooks: [handler('user-prompt-submit-note.mjs')] }],
    Stop: [{ hooks: [handler('stop-hold.mjs', 10)] }],
  });
  write(root, `${P}/hooks/hooks.json`, JSON.stringify(claude));
  // Naming a script in Antigravity's file, in any shape, opts it in. Sync writes its entries from the
  // Claude Code ones and leaves out events, tools and handlers it can't carry over exactly.
  const current = JSON.parse(read(root, `${P}/hooks.json`));
  current.picked = {
    Stop: ['guard', 'edits', 'mcp'].map((n) => ({ command: `node ./hooks/pre-tool-use-${n}.mjs` })),
    notes: [
      'hooks/user-prompt-submit-note.mjs',
      'hooks/stop-hold.mjs',
      'hooks/pre-tool-use-flagged.mjs',
      'hooks/pre-tool-use-skill-log.mjs',
      'hooks/session-start-narrow.mjs',
    ],
  };
  write(root, `${P}/hooks.json`, JSON.stringify(current));
  applySync(root, planSync(root, vars));
  const hooks = JSON.parse(read(root, `${P}/hooks.json`));
  expect(Object.keys(hooks)).toEqual(['skill-log', 'guard', 'edits', 'hold']);
  expect(hooks.guard).toEqual({
    PreToolUse: [
      {
        matcher: 'run_command',
        hooks: [{ type: 'command', command: 'node ./hooks/pre-tool-use-guard.mjs', timeout: 5 }],
      },
    ],
  });
  expect(hooks.edits.PreToolUse[0].matcher).toBe(
    'replace_file_content|multi_replace_file_content|write_to_file',
  );
  expect(hooks.hold).toEqual({
    Stop: [{ type: 'command', command: 'node ./hooks/stop-hold.mjs', timeout: 10 }],
  });
  expect(planSync(root, vars)).toEqual([]);
  // A script the Claude Code hooks stop registering leaves Antigravity's file on the next sync.
  claude.hooks.Stop = [];
  write(root, `${P}/hooks/hooks.json`, JSON.stringify(claude));
  applySync(root, planSync(root, vars));
  expect(Object.keys(JSON.parse(read(root, `${P}/hooks.json`)))).toEqual([
    'skill-log',
    'guard',
    'edits',
  ]);
});

test('the usage log hook records skill reads from Claude Code, Codex and Antigravity', () => {
  const root = copy();
  const home = mkdtempSync(join(tmpdir(), 'sidecut-hook-home-'));
  scratch.push(home);
  const skill = `${root}/${P}/skills/demo-status/SKILL.md`;
  const run = (input: object) =>
    spawnSync(process.execPath, [join(root, HOOK)], {
      input: JSON.stringify(input),
      env: { PATH: process.env.PATH, HOME: home, USERPROFILE: home },
      encoding: 'utf8',
    });
  for (const input of [
    { tool_name: 'Skill', tool_input: { skill: `${ID}:demo-status` } },
    { tool_name: 'Bash', tool_input: { command: `cat ${skill}` }, turn_id: 't1' },
    // agy reads with read_file and `Path`, as a real run on 2026-11-24 showed; the app uses view_file.
    { toolCall: { name: 'read_file', args: { Path: skill } }, conversationId: 'c1' },
    { toolCall: { name: 'view_file', args: { AbsolutePath: skill } }, conversationId: 'c2' },
    { toolCall: { name: 'run_command', args: { CommandLine: `head -5 ${skill}` } } },
    // A failed read, a later chunk, another copy of the plugin and another tool don't count.
    { toolCall: { name: 'view_file', args: { AbsolutePath: skill } }, error: 'not found' },
    { toolCall: { name: 'view_file', args: { AbsolutePath: skill, StartLine: 40 } } },
    { toolCall: { name: 'read_file', args: { Path: skill, StartLine: 40 } } },
    {
      toolCall: {
        name: 'view_file',
        args: { AbsolutePath: `/elsewhere/${P}/skills/demo-status/SKILL.md` },
      },
    },
    { toolCall: { name: 'grep_search', args: { SearchPath: skill } } },
  ])
    expect(run(input).status).toBe(0);
  const lines = readFileSync(join(home, '.sidecut', 'skill-log.jsonl'), 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  expect(lines.map((l) => `${l.plugin} ${l.skill} ${l.host}`)).toEqual([
    `${ID} demo-status claude-code`,
    `${ID} demo-status codex`,
    `${ID} demo-status antigravity`,
    `${ID} demo-status antigravity`,
    `${ID} demo-status antigravity`,
  ]);
});

test('a hook kept under its rule is left alone, and each difference is reported once', () => {
  const root = copy();
  write(root, HOOK, `${read(root, HOOK)}// ours\n`);
  rmSync(join(root, `${P}/hooks.json`));
  const codesOf = () => {
    const report = new Report();
    checkRepo(root, report);
    // This copy isn't built or installed, so only the rules this test is about are looked at.
    const about = ['ANTIGRAVITY_MISSING', 'HOOK_SKILL_LOG', 'REPO_SYNC'];
    return report.problems
      .map((p) => p.code)
      .filter((c) => about.includes(c))
      .sort();
  };
  expect(codesOf()).toEqual(['ANTIGRAVITY_MISSING', 'HOOK_SKILL_LOG']);
  pkg(root, (v) => {
    v.sidecut = { keep: { HOOK_SKILL_LOG: 'Our own log format.' } };
  });
  const kept = (_file: string, code?: string) => code === 'HOOK_SKILL_LOG';
  expect(planSync(root, vars, kept).map((c) => c.file)).toEqual([`${P}/hooks.json`]);
  expect(codesOf()).toEqual(['ANTIGRAVITY_MISSING']);
});

test("an unreadable .mcp.json leaves Antigravity's MCP config alone", () => {
  const root = copy();
  write(root, `${P}/.mcp.json`, '{ not json');
  expect(files(root)).not.toContain(`${P}/mcp_config.json`);
  const report = new Report();
  checkRepo(root, report);
  expect(report.problems.map((p) => p.code)).not.toContain('ANTIGRAVITY_UNEXPECTED');
});

/** Makes the copy a repo that ships the plugin beside other work, as sidecut-ops ships sidecut-ci. */
function besideRepo(): string {
  const root = copy();
  for (const host of ['.claude-plugin', '.codex-plugin']) {
    const path = `${P}/${host}/plugin.json`;
    const manifest = JSON.parse(read(root, path));
    manifest.repository = 'https://github.com/SidecutStudio/demo-ops';
    write(root, path, `${JSON.stringify(manifest, null, 2)}\n`);
  }
  pkg(root, (v) => Object.assign(v, { name: 'demo-ops' }));
  applySync(root, planSync(root, vars));
  // The repo's own files: no CLAUDE.md, its own voice, AGENTS.md and build script, and an older
  // TypeScript than the template's.
  rmSync(join(root, 'CLAUDE.md'));
  write(root, 'VOICE.md', '# Voice\n\nHow demo-ops sounds.\n');
  write(root, 'scripts/build-server.ts', '// demo-ops builds its own way\n');
  write(root, 'AGENTS.md', '# demo-ops\n\nRunners and the demo plugin.\n');
  pkg(root, (v) => {
    v.devDependencies.typescript = '1.0.0';
  });
  git(root, 'init', '-q');
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'base');
  return root;
}

test('a plugin beside other work gets its hook, Antigravity files and eval script synced', () => {
  const root = besideRepo();
  for (const file of ANTIGRAVITY) rmSync(join(root, file));
  write(root, HOOK, read(root, HOOK).replace('antigravity', 'old'));
  write(root, 'scripts/eval.mjs', '// copied by hand\n');
  git(root, 'commit', '-qam', 'drift');
  const result = cli(root);
  expect(result.stdout).not.toContain('Nothing to sync');
  expect(result.status, result.stderr).toBe(0);
  const beside = { ...vars, repo: 'demo-ops', scope: 'beside' as const };
  expect(planSync(root, beside)).toEqual([]);
  for (const file of ANTIGRAVITY) expect(existsSync(join(root, file))).toBe(true);
  expect(read(root, 'scripts/eval.mjs')).toContain('sidecut-agentskills');
  // Nothing the repo chose not to have comes back, and its own files and tools are left alone.
  expect(existsSync(join(root, 'CLAUDE.md'))).toBe(false);
  expect(read(root, 'VOICE.md')).toBe('# Voice\n\nHow demo-ops sounds.\n');
  expect(read(root, 'scripts/build-server.ts')).toBe('// demo-ops builds its own way\n');
  expect(read(root, 'AGENTS.md')).toBe('# demo-ops\n\nRunners and the demo plugin.\n');
  expect(JSON.parse(read(root, 'package.json')).devDependencies.typescript).toBe('1.0.0');
  // The checker names the same drift, so the repo's own check fails until it syncs.
  write(root, 'scripts/eval.mjs', '// copied by hand\n');
  const report = new Report();
  checkRepo(root, report);
  // The sync fixture has no built server, so only the sync findings are compared.
  expect(report.problems.filter((p) => p.code === 'REPO_SYNC').map((p) => p.file)).toEqual([
    'scripts/eval.mjs',
  ]);
});

test('the eval runner finds the plugin when the package is named after something else', () => {
  const runner = readFileSync(
    join(import.meta.dirname, '..', 'scripts', 'sidecut-eval.ts'),
    'utf8',
  );
  expect(runner).not.toContain("JSON.parse(readFileSync(join(root, 'package.json')");
  expect(runner).toContain("existsSync(join(root, 'plugins', f, '.claude-plugin', 'plugin.json'))");
});

test("sync adds the git-env block to an existing test preload, and doesn't create one", () => {
  const root = copy();
  write(root, 'tests/setup.ts', "process.env.SIDECUT_SKILL_LOG = '0';\nexport {};\n");
  expect(files(root)).toEqual(['tests/setup.ts']);
  applySync(root, planSync(root, vars));
  const setup = read(root, 'tests/setup.ts');
  expect(setup).toContain('// sidecut:start git-env');
  expect(setup).toContain("if (key.startsWith('GIT_')) delete process.env[key];");
  expect(setup.startsWith('// sidecut:start git-env')).toBe(true);
  expect(planSync(root, vars)).toEqual([]);
  rmSync(join(root, 'tests/setup.ts'));
  expect(files(root)).toEqual([]);
});

test('the git-env block drops what a git hook exports before any test runs', () => {
  const root = copy();
  const probe = join(root, 'tests', 'probe.ts');
  writeFileSync(
    probe,
    `${read(root, 'tests/setup.ts')}\nconsole.log(Object.keys(process.env).filter((k) => k.startsWith('GIT_')).join(','));\n`,
  );
  const run = spawnSync(process.execPath, [probe], {
    encoding: 'utf8',
    env: { ...process.env, GIT_DIR: '/elsewhere/.git', GIT_INDEX_FILE: 'x' },
  });
  expect(run.stderr).toBe('');
  expect(run.stdout.trim()).toBe('');
});

test('a file that only mentions the markers gets no block beside other work', () => {
  const root = besideRepo();
  const text = '# demo-ops\n\nSync fills blocks marked `sidecut:start house-style`.\n';
  write(root, 'AGENTS.md', text);
  applySync(root, planSync(root, { ...vars, repo: 'demo-ops', scope: 'beside' }));
  expect(read(root, 'AGENTS.md')).toBe(text);
});

test("the git-env block goes after a preload's imports, which have to come first", () => {
  const root = copy();
  write(
    root,
    'tests/setup.ts',
    "// Loaded before every test file.\nimport {\n  quietGitEnv,\n} from './git-env.ts';\nimport './other.ts';\n\nquietGitEnv();\nimport.meta.x = 1;\n",
  );
  applySync(root, planSync(root, vars));
  expect(read(root, 'tests/setup.ts')).toMatch(
    /^\/\/ Loaded before every test file\.\nimport \{\n {2}quietGitEnv,\n\} from '\.\/git-env\.ts';\nimport '\.\/other\.ts';\n\n\/\/ sidecut:start git-env\n[\s\S]*\/\/ sidecut:end git-env\n\nquietGitEnv\(\);\nimport\.meta\.x = 1;\n$/,
  );
});

test('sidecut-sync protects bun.lock, keeps packageManager, and runs bun install in Bun repos', () => {
  const root = besideRepo();
  rmSync(join(root, 'package-lock.json'), { force: true });
  write(root, 'bun.lock', '{ "lockfileVersion": 1 }\n');
  pkg(root, (v) => {
    v.packageManager = 'bun@1.4.5';
    v.devDependencies['sidecut-agentskills'] = 'github:SidecutStudio/sidecut-agentskills#v0.1.0';
  });
  expect(usesBun(root)).toBe(true);
  expect(lockfileOf(root)).toBe('bun.lock');
  expect(installCommand(root)).toEqual(['bun', ['install']]);

  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'bun setup');

  // Uncommitted bun.lock edits block sync so user work is not overwritten.
  write(root, 'bun.lock', '{ "lockfileVersion": 1, "dirty": true }\n');
  const dirty = cli(root);
  expect(dirty.status).toBe(1);
  expect(dirty.stderr).toContain('bun.lock');

  git(root, 'checkout', '--', 'bun.lock');

  // Provide a fake bun executable on PATH so the test verifies `bun install` without network.
  const binDir = mkdtempSync(join(tmpdir(), 'sidecut-bun-bin-'));
  scratch.push(binDir);
  const log = join(binDir, 'calls.log');
  const bunBin = join(binDir, 'bun');
  writeFileSync(bunBin, `#!/bin/sh\necho "bun:$*" >> "${log}"\n`);
  chmodSync(bunBin, 0o755);
  // Windows finds bun.cmd on PATH ahead of a real bun further along it.
  if (process.platform === 'win32') writeFileSync(`${bunBin}.cmd`, `@echo bun:%*>> "${log}"\r\n`);

  const synced = spawnSync(
    process.execPath,
    [join(import.meta.dirname, '..', 'scripts', 'sync.ts'), root],
    {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${binDir}${delimiter}${process.env.PATH ?? ''}` },
    },
  );
  expect(synced.status, synced.stderr).toBe(0);
  expect(readFileSync(log, 'utf8').trim()).toBe('bun:install');
  expect(existsSync(join(root, 'package-lock.json'))).toBe(false);
  const updatedPkg = JSON.parse(read(root, 'package.json'));
  expect(updatedPkg.packageManager).toBe('bun@1.4.5');
  expect(updatedPkg.devDependencies['sidecut-agentskills']).toBe(
    `github:SidecutStudio/sidecut-agentskills#v${ownVersion}`,
  );
});

/** Puts a fresh scaffold back on the layout before 2.27.0, with a guide and a data file of its own. */
function legacyLayout(root: string): void {
  const p = join(root, 'plugins', ID);
  const move = (from: string, to: string) => {
    mkdirSync(join(to, '..'), { recursive: true });
    renameSync(from, to);
  };
  move(join(p, 'references', 'user-input.md'), join(p, 'server', 'data', 'user-input.md'));
  rmSync(join(p, 'references'), { recursive: true });
  move(join(root, 'src', 'server'), join(p, 'server', 'src'));
  rmSync(join(root, 'src'), { recursive: true });
  // The scaffold carries no bundle until it is built; a stand-in is enough to move.
  write(root, `plugins/${ID}/server/index.mjs`, 'export {};\n');
  write(root, `plugins/${ID}/server/THIRD_PARTY_LICENSES.txt`, '\n');
  const edit = (file: string, from: string, to: string) =>
    write(root, file, read(root, file).replaceAll(from, to));
  for (const f of ['.mcp.json', 'mcp.json', 'mcp_config.json'])
    edit(`plugins/${ID}/${f}`, 'scripts/server.mjs', 'server/index.mjs');
  edit('tsconfig.json', '"src"', '"plugins/*/server/src"');
  // The source finds the manifest as the template before 2.27.0 did, from two folders deeper.
  edit(
    `plugins/${ID}/server/src/index.ts`,
    `../../plugins/${ID}/.claude-plugin/plugin.json`,
    '../../.claude-plugin/plugin.json',
  );
  edit(
    `plugins/${ID}/server/src/index.ts`,
    'from the bundled scripts/server.mjs or from src/server/.',
    'from the bundled server/index.mjs or from server/src/.',
  );
  edit('biome.json', 'plugins/*/scripts/server.mjs', 'plugins/*/server/index.mjs');
  edit('SECURITY.md', '`node` runs `scripts/server.mjs`', '`node` runs `server/index.mjs`');
  edit('tests/plugin.test.ts', "'scripts', 'server.mjs'", "'server', 'index.mjs'");
  write(
    root,
    `plugins/${ID}/server/data/notes-guide.md`,
    '# Notes guide\n\nHow notes are named.\n',
  );
  write(root, `plugins/${ID}/server/data/pool.json`, '{}\n');
  const skill = `plugins/${ID}/skills/demo-status/SKILL.md`;
  edit(
    skill,
    '## Done when',
    'Follow `server/data/notes-guide.md` from the loaded plugin root.\n\n## Done when',
  );
}

test('sync moves a plugin to the 2.27.0 layout, leaves pointers and lists what it does not know', () => {
  const root = copy();
  legacyLayout(root);
  const P = `plugins/${ID}`;
  const plan = planLayout(root, ID, ownVersion);
  expect(plan.moves).toContainEqual({
    from: `${P}/server/index.mjs`,
    to: `${P}/scripts/server.mjs`,
  });
  expect(plan.moves).toContainEqual({
    from: `${P}/server/src/index.ts`,
    to: 'src/server/index.ts',
  });
  expect(plan.listed.map((l) => l.file)).toEqual([`${P}/server/data/pool.json`]);
  git(root, 'init', '-q');
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'old layout');
  const check = cli(root, '--check');
  expect(check.status).toBe(1);
  expect(check.stdout).toContain(`Would move ${P}/server/index.mjs to ${P}/scripts/server.mjs`);
  expect(existsSync(join(root, P, 'server', 'index.mjs'))).toBe(true);
  const synced = cli(root);
  expect(synced.stderr).toBe('');
  expect(synced.status).toBe(0);
  expect(synced.stdout).toContain(`Left for you: ${P}/server/data/pool.json`);
  for (const file of [
    `${P}/scripts/server.mjs`,
    `${P}/scripts/THIRD_PARTY_LICENSES.txt`,
    'src/server/index.ts',
    `${P}/references/user-input.md`,
    `${P}/references/notes-guide.md`,
    `${P}/server/data/pool.json`,
  ])
    expect(existsSync(join(root, file)), file).toBe(true);
  expect(existsSync(join(root, P, 'server', 'src'))).toBe(false);
  expect(read(root, `${P}/server/data/notes-guide.md`)).toMatch(
    /^This guide moved to `references\/notes-guide.md` in Agentskills [\d.]+; read it there/,
  );
  expect(JSON.parse(read(root, `${P}/.mcp.json`)).mcpServers.demo.args).toEqual([
    '${CLAUDE_PLUGIN_ROOT}/scripts/server.mjs',
  ]);
  expect(read(root, 'tsconfig.json')).toContain('"src/server"');
  expect(read(root, 'src/server/index.ts')).toContain(
    `"../../plugins/${ID}/.claude-plugin/plugin.json"`,
  );
  expect(read(root, 'src/server/index.ts')).toContain(
    'from the bundled scripts/server.mjs or from src/server/.',
  );
  expect(read(root, `${P}/skills/demo-status/SKILL.md`)).toContain('`references/notes-guide.md`');
  expect(read(root, 'SECURITY.md')).toContain('`node` runs `scripts/server.mjs`');
  // git sees renames, so the move keeps each file's history.
  const status = spawnSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' });
  expect(status.stdout).toContain(`R  ${P}/server/index.mjs -> ${P}/scripts/server.mjs`);
  expect(planSync(root, vars)).toEqual([]);
  expect(planLayout(root, ID, ownVersion).moves).toEqual([]);
});

test('a plugin still on the layout before 2.27.0 has no blocking problem the new layout lacks', () => {
  const fresh = new Report();
  checkRepo(copy(), fresh);
  const root = copy();
  legacyLayout(root);
  // Like the fresh scaffold, it carries no bundle until it is built.
  rmSync(join(root, `plugins/${ID}/server/index.mjs`));
  rmSync(join(root, `plugins/${ID}/server/THIRD_PARTY_LICENSES.txt`));
  const old = new Report();
  checkRepo(root, old);
  const before = new Set(fresh.problems.map((p) => p.code));
  expect(old.problems.filter((p) => !before.has(p.code))).toEqual([]);
  expect(old.advisories.map((p) => p.code)).toContain('LAYOUT_LEGACY');
});

test('a server that reads its data by a worked-out name keeps every data file and itself in place', () => {
  const root = copy();
  legacyLayout(root);
  const P = `plugins/${ID}`;
  const src = `${P}/server/src/index.ts`;
  write(
    root,
    src,
    `${read(root, src)}\nexport const topic = (name: string) =>\n  readFileSync(join(import.meta.dirname, 'data', \`\${name}.md\`), 'utf8');\n`,
  );
  const plan = planLayout(root, ID, ownVersion);
  expect(plan.moves).toEqual([]);
  expect(plan.pointers).toEqual([]);
  const listed = plan.listed.map((l) => l.file);
  expect(listed).toContain(`${P}/server/data/ (3 files)`);
  expect(listed).toContain(`${P}/server/index.mjs`);
});

test('a bundle with no source that builds a data path keeps its data where it is', () => {
  const root = copy();
  legacyLayout(root);
  const P = `plugins/${ID}`;
  rmSync(join(root, P, 'server', 'src'), { recursive: true });
  write(root, `${P}/server/index.mjs`, 'const d=join(here,"data");export{d};\n');
  const plan = planLayout(root, ID, ownVersion);
  expect(plan.moves).toEqual([]);
  expect(plan.listed.map((l) => l.file)).toContain(`${P}/server/data/ (3 files)`);
});

test('a hook that builds the old server path from segments stops the data moves', () => {
  const root = copy();
  legacyLayout(root);
  const P = `plugins/${ID}`;
  write(
    root,
    `${P}/hooks/read-guide.mjs`,
    "const g = join(root, 'server', 'data', 'notes-guide.md');\n",
  );
  const plan = planLayout(root, ID, ownVersion);
  expect(plan.moves.filter((m) => m.from.includes('/server/data/'))).toEqual([]);
  expect(plan.listed.find((l) => l.file === `${P}/server/data/ (3 files)`)?.why).toContain(
    'hooks/read-guide.mjs',
  );
});

/** The plan for a legacy scaffold after `extra` is written, and the data files it listed. */
function heldPlan(extra: Record<string, string>) {
  const root = copy();
  legacyLayout(root);
  for (const [file, text] of Object.entries(extra)) {
    const old = existsSync(join(root, file)) ? read(root, file) : '';
    mkdirSync(join(root, file, '..'), { recursive: true });
    write(root, file, `${old}${text}`);
  }
  const plan = planLayout(root, ID, ownVersion);
  const held = plan.listed.find((l) => l.file === `plugins/${ID}/server/data/ (3 files)`);
  return { plan, held };
}

test.each([
  [
    "a source file outside server/ that the server imports (Offloadr's shape)",
    {
      [`plugins/${ID}/server/src/index.ts`]: "\nexport * from '../../../../server/prompts.ts';\n",
      'server/prompts.ts':
        'export const prompt = (file: string) => pluginFile(`server/data/${file}`);\n',
    },
  ],
  [
    'a constant that names the folder',
    {
      [`plugins/${ID}/server/src/index.ts`]:
        "\nconst DATA = 'data';\nexport const g = (n: string) => join(import.meta.dirname, DATA, `${n}.md`);\n",
    },
  ],
  [
    'segments joined by hand',
    {
      [`plugins/${ID}/server/src/index.ts`]:
        "\nexport const g = (n: string) => [import.meta.dirname, 'data', n].join('/');\n",
    },
  ],
  [
    'a hook that names the folder as one segment',
    {
      [`plugins/${ID}/hooks/guide.mjs`]:
        "const g = (n) => join(root, 'server/data', `${n}.md`);\nexport { g };\n",
    },
  ],
  [
    'a shell script in a skill',
    {
      [`plugins/${ID}/skills/demo-status/scripts/guide.sh`]:
        '#!/bin/sh\ncat "$CLAUDE_PLUGIN_ROOT/server/data/$1.md"\n',
    },
  ],
])('sync holds every data file when %s could read it by a worked-out name', (_, extra) => {
  const { plan, held } = heldPlan(extra);
  expect(plan.moves.filter((m) => m.from.includes('/server/data/'))).toEqual([]);
  expect(plan.pointers).toEqual([]);
  expect(held?.why).toBeTruthy();
});

test('a web address ending in /data, or a traversal guard, holds nothing back', () => {
  const { plan, held } = heldPlan({
    [`plugins/${ID}/server/src/index.ts`]:
      "\nexport const api = 'https://api.example.com/v1/data';\nexport const safe = (rel: string) => !rel.startsWith('..') && rel !== '..';\n",
  });
  expect(held).toBeUndefined();
  expect(plan.moves.map((m) => m.from)).toContain(`plugins/${ID}/server/data/notes-guide.md`);
  expect(plan.moves.map((m) => m.from)).toContain(`plugins/${ID}/server/index.mjs`);
});

test('source that finds another file from import.meta keeps the server in place', () => {
  const root = copy();
  legacyLayout(root);
  const P = `plugins/${ID}`;
  const src = `${P}/server/src/index.ts`;
  write(
    root,
    src,
    `${read(root, src)}\nexport const icon = new URL('../../assets/icon.png', import.meta.url);\n`,
  );
  const plan = planLayout(root, ID, ownVersion);
  expect(plan.moves.map((m) => m.from)).not.toContain(`${P}/server/index.mjs`);
  expect(plan.listed.find((l) => l.file === `${P}/server/index.mjs`)?.why).toContain(
    '../../assets/icon.png from import.meta',
  );
});

test('a second sync reports no pointer as a clash, and AGENTS.md outside the blocks is listed', () => {
  const root = copy();
  legacyLayout(root);
  write(
    root,
    'AGENTS.md',
    `${read(root, 'AGENTS.md')}\nThe server lives in server/src/ and builds a Codex profile.\n`,
  );
  write(root, 'docs/app-notes.md', 'The app keeps its own server/data/notes-guide.md.\n');
  git(root, 'init', '-q');
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'old layout');
  const synced = cli(root);
  expect(synced.status, synced.stderr).toBe(0);
  expect(synced.stdout).toMatch(/Left for you: AGENTS\.md:\d+/);
  // Outside the plugin only the plugins/<id>/ forms are ours, so an app's own mention stays.
  expect(read(root, 'docs/app-notes.md')).toContain('server/data/notes-guide.md');
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'synced');
  const again = planLayout(root, ID, ownVersion);
  expect(again.moves).toEqual([]);
  expect(again.listed.filter((l) => l.why.includes('already exists'))).toEqual([]);
});

test("a pointer an earlier Agentskills release left goes once its release is over; a plugin's own stays listed", () => {
  const root = copy();
  const P = `plugins/${ID}`;
  mkdirSync(join(root, P, 'server', 'data'), { recursive: true });
  write(root, `${P}/references/old-guide.md`, '# Old guide\n\nRead me.\n');
  write(
    root,
    `${P}/server/data/old-guide.md`,
    'This guide moved to `references/old-guide.md` in Agentskills 2.27.0; read it there, from the loaded plugin root.\n',
  );
  write(root, `${P}/references/own-guide.md`, '# Own guide\n\nRead me.\n');
  write(
    root,
    `${P}/server/data/own-guide.md`,
    'This guide moved to `references/own-guide.md` in Demo 1.2.0; read it there, from the loaded plugin root.\n',
  );
  write(
    root,
    `${P}/server/data/new-guide.md`,
    `This guide moved to \`references/old-guide.md\` in Agentskills ${ownVersion}; read it there, from the loaded plugin root.\n`,
  );
  const plan = planLayout(root, ID, '2.28.0');
  expect(plan.removes).toEqual([`${P}/server/data/old-guide.md`]);
  expect(plan.listed.map((l) => l.file)).toContain(`${P}/server/data/own-guide.md`);
  expect(planLayout(root, ID, '2.27.0').removes).toEqual([]);
  // One with more than the line sync wrote is the author's to check.
  write(root, `${P}/references/kept-guide.md`, '# Kept guide\n\nRead me.\n');
  write(
    root,
    `${P}/server/data/kept-guide.md`,
    'This guide moved to `references/kept-guide.md` in Agentskills 2.27.0; read it there, from the loaded plugin root.\n\nOur own note.\n',
  );
  const withNote = planLayout(root, ID, '2.28.0');
  expect(withNote.removes).toEqual([`${P}/server/data/old-guide.md`]);
  expect(withNote.listed.map((l) => l.file)).toContain(`${P}/server/data/kept-guide.md`);
  git(root, 'init', '-q');
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'pointers');
  if (ownVersion !== '2.27.0') {
    // --check fails while a removal is pending.
    const checked = cli(root, '--check');
    expect(checked.stdout).toContain(
      `Would remove the old pointer at ${P}/server/data/old-guide.md`,
    );
    expect(checked.status).not.toBe(0);
  }
  const synced = cli(root);
  expect(synced.status, synced.stderr).toBe(0);
  if (ownVersion !== '2.27.0') {
    expect(synced.stdout).toContain(`Removed the old pointer at ${P}/server/data/old-guide.md`);
    expect(existsSync(join(root, P, 'server', 'data', 'old-guide.md'))).toBe(false);
  }
  expect(existsSync(join(root, P, 'server', 'data', 'own-guide.md'))).toBe(true);
  expect(existsSync(join(root, P, 'server', 'data', 'new-guide.md'))).toBe(true);
  expect(existsSync(join(root, P, 'server', 'data', 'kept-guide.md'))).toBe(true);
});

test('a tracked pointer git rm refuses stays on disk', () => {
  const root = copy();
  const P = `plugins/${ID}`;
  mkdirSync(join(root, P, 'server', 'data'), { recursive: true });
  write(root, `${P}/references/old-guide.md`, '# Old guide\n\nRead me.\n');
  const pointer =
    'This guide moved to `references/old-guide.md` in Agentskills 2.27.0; read it there, from the loaded plugin root.\n';
  write(root, `${P}/server/data/old-guide.md`, pointer);
  git(root, 'init', '-q');
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'pointers');
  const plan = planLayout(root, ID, '2.28.0');
  // Staged changes make git rm refuse without --force: the file must stay.
  write(root, `${P}/server/data/old-guide.md`, `${pointer}staged\n`);
  git(root, 'add', `${P}/server/data/old-guide.md`);
  write(root, `${P}/server/data/old-guide.md`, pointer);
  applyLayout(root, ID, { ...plan, moves: [], pointers: [], replace: [] });
  expect(existsSync(join(root, P, 'server', 'data', 'old-guide.md'))).toBe(true);
});

test('AGENTS.md lines name the old layout only by its paths, not a host file or a line saying none ship', () => {
  const old = [
    'The server is `plugins/demo/server/index.mjs`.',
    'Guides live in server/data/.',
    'Profiles are in `plugins/demo/codex/agents/demo-reviewer.toml`.',
    'The build writes `plugins/demo/codex/agents`.',
    'Profiles live in codex/agents.',
    'The reviewer is `plugins/demo/agents/reviewer.md`.',
    'Each subagent ships a Codex profile.',
    // A "no" in another clause doesn't say none ship.
    'Run the build with no flags; it writes Codex profiles.',
    'There is no hook, but each subagent ships a Codex profile.',
  ];
  for (const line of old) expect(namesOldLayout(line, 'plugins/demo'), line).toBe(true);
  const fine = [
    'Codex reads `~/.codex/AGENTS.md` too.',
    'Solo ships no agent types or Codex profiles.',
    'The plugin never ships Codex profiles.',
    'Project subagents go in `.codex/agents/`.',
    'See codex/agents.md for the history.',
    'An observer runs before the server starts.',
  ];
  for (const line of fine) expect(namesOldLayout(line, 'plugins/demo'), line).toBe(false);
});
