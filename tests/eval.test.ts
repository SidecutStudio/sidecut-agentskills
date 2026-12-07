import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, expect, test } from 'vitest';
import { frontmatter, readCases, skillFor } from '../src/server/eval/cases.ts';
import { writeAgents, writeFree } from '../src/server/eval/definition.ts';

const temps: string[] = [];
afterAll(() => {
  for (const t of temps) rmSync(t, { recursive: true, force: true });
});
const temp = () => {
  const t = mkdtempSync(join(tmpdir(), 'sidecut-eval-'));
  temps.push(t);
  return t;
};
const put = (root: string, file: string, text: string) => {
  mkdirSync(join(root, file, '..'), { recursive: true });
  writeFileSync(join(root, file), text);
};

/** A plugin repo with one positive case, one negative case and a behaviour case. */
function repo(profile = 'sidecut') {
  const root = temp();
  put(root, 'package.json', JSON.stringify({ name: 'demo' }));
  if (profile) put(root, '.agentskills.json', JSON.stringify({ profile }));
  put(root, 'plugins/demo/.claude-plugin/plugin.json', '{"name":"demo"}');
  put(
    root,
    'evals/demo-status-trigger/prompt.md',
    '---\ntags: [trigger]\nruns: 1\nmax_turns: 6\nallowed_tools: [Read, Skill]\n---\nIs the demo plugin connected?\n',
  );
  put(
    root,
    'evals/demo-status-trigger/graders/skill-fired.md',
    '---\ntype: tool_used\ntool: Skill\ninput_match: "demo:demo-status"\nmin: 1\narm: with-only\n---\n',
  );
  put(
    root,
    'evals/negative-other/prompt.md',
    '---\ntags: [negative]\nruns: 1\nmax_turns: 6\nallowed_tools: [Read, Skill]\n---\nIs the calendar plugin connected?\n',
  );
  put(
    root,
    'evals/negative-other/graders/no-skill.md',
    `---\ntype: tool_used\ntool: Skill\ninput_match: '"skill"\\s*:\\s*"demo:demo-status"'\nmin: 0\nmax: 0\narm: both\n---\n`,
  );
  put(
    root,
    'evals/demo-write-readme/prompt.md',
    '---\ntags: [behavior]\nruns: 1\nmax_turns: 12\nallowed_tools: [Read, Skill, Write]\n---\nRewrite my README.\n',
  );
  put(
    root,
    'evals/demo-write-readme/case.yaml',
    'schema_version: "1.1"\ncontext:\n  scaffold_script: fixture.sh\n',
  );
  put(root, 'evals/demo-write-readme/fixture.sh', 'printf "# Old\\n" > README.md\n');
  put(
    root,
    'evals/demo-write-readme/graders/fired.md',
    '---\ntype: tool_used\ntool: Skill\ninput_match: "demo:demo-write"\nmin: 1\narm: with-only\n---\n',
  );
  put(
    root,
    'evals/demo-write-readme/graders/rewritten.md',
    "---\ntype: regex\ntarget: { source: file, path: README.md }\npattern: '^# Old$'\nflags: m\nmatch: not_contains\n---\n",
  );
  put(
    root,
    'evals/demo-write-readme/graders/kept.md',
    "---\ntype: file_exists\npath: 'README*'\nexists: true\n---\n",
  );
  return root;
}

test('frontmatter reads flow lists, maps and quoted patterns as the cases write them', () => {
  const f = frontmatter(
    `---\ntags: [trigger, portability]\ntarget: { source: file, path: README.md }\ninput_match: '"skill"\\s*:\\s*"a:b"'\nmax: 0\n---\nBody\n`,
  );
  expect(f?.data).toEqual({
    tags: ['trigger', 'portability'],
    target: { source: 'file', path: 'README.md' },
    input_match: '"skill"\\s*:\\s*"a:b"',
    max: 0,
  });
  expect(f?.body).toBe('Body');
});

test('skillFor finds a skill name the input_match accepts, or none for a real pattern', () => {
  expect(skillFor('demo:demo-status')).toBe('demo:demo-status');
  expect(skillFor('"skill"\\s*:\\s*"demo:demo"')).toBe('demo:demo');
  expect(skillFor('builder:')).toBe('builder:stand-in');
  expect(skillFor('demo:(a|b)')).toBeNull();
});

test('readCases maps every grader the fleet uses and names each one it cannot', () => {
  const root = repo();
  expect(readCases(root).problems).toEqual([]);
  expect(readCases(root).cases.map((c) => [c.name, c.graders.map((g) => g.kind)])).toEqual([
    ['demo-status-trigger', ['tool_used']],
    ['demo-write-readme', ['tool_used', 'file_exists', 'regex']],
    ['negative-other', ['tool_used']],
  ]);
  const g = (file: string, text: string) =>
    put(root, `evals/demo-status-trigger/graders/${file}`, text);
  g('a.md', '---\ntype: llm\n---\n');
  g('b.md', '---\ntype: tool_used\ntool: Bash\ninput_match: x\n---\n');
  g('c.md', '---\ntype: tool_used\ntool: Skill\ninput_match: "demo:(a|b)"\n---\n');
  g('d.md', '---\ntype: tool_used\ntool: Skill\ninput_match: demo:x\nmin: 2\nmax: 1\n---\n');
  g('e.md', '---\ntype: tool_used\ntool: Skill\ninput_match: demo:x\narm: one\n---\n');
  g('f.md', '---\ntype: regex\npattern: "("\n---\n');
  expect(
    readCases(root).problems.map((p) => [p.where.split('/').pop(), p.message.split(/[,.:]/)[0]]),
  ).toEqual([
    ['a.md', "Grader type llm can't run in Agent Issue"],
    ['b.md', 'A tool_used grader must be on the Skill tool'],
    ['c.md', 'No skill name matches input_match demo'],
    ['d.md', 'max (1) is below min (2)'],
    ['e.md', 'arm must be with-only or both'],
    ['f.md', "pattern isn't a regular expression"],
  ]);
});

test('the free definition proves each tool grader with a good and a bad stand-in', () => {
  const root = repo();
  const out = join(temp(), 'free');
  const w = writeFree(out, 'demo', readCases(root).cases);
  expect(w).toMatchObject({ cells: 6, agentOnly: 2 });
  const def = JSON.parse(readFileSync(w.file, 'utf8'));
  expect(def.variants.map((v: { label: string; auth: string }) => `${v.label}:${v.auth}`)).toEqual([
    'good-stand-in:none',
    'bad-stand-in:none',
  ]);
  expect(JSON.parse(readFileSync(join(out, 'standins.json'), 'utf8'))).toEqual({
    'demo-status-trigger': { good: ['demo:demo-status'], bad: [] },
    'demo-write-readme': { good: ['demo:demo-write'], bad: [] },
    'negative-other': { good: [], bad: ['demo:demo-status'] },
  });
  // The stand-in prints Claude Code's stream with the skill call the map names.
  const r = spawnSync(process.execPath, [join(out, 'standin.mjs')], {
    env: {
      ...process.env,
      STANDIN: 'bad',
      STANDIN_CASE: 'negative-other',
      STANDIN_MAP: join(out, 'standins.json'),
    },
    encoding: 'utf8',
  });
  expect(r.stdout).toContain('"input":{"skill":"demo:demo-status"}');
});

test('the checks apply tool_used, regex and file_exists the way the plugin eval does', async () => {
  const root = repo();
  const out = join(temp(), 'agents');
  writeAgents(
    out,
    'demo',
    join(root, 'plugins', 'demo'),
    readCases(root).cases,
    ['claude'],
    'login',
  );
  const load = async (name: string) =>
    (await import(pathToFileURL(join(out, 'checks', `${name}.mjs`)).href)).default;
  const fired = await load('negative-other--no-skill');
  const call = (skill: string) => ({ name: 'Skill', input: { skill }, isError: false });
  expect(fired('', { toolCalls: [call('demo:demo-status')] }).pass).toBe(false);
  expect(fired('', { toolCalls: [call('demo:other')] }).pass).toBe(true);
  const ws = temp();
  writeFileSync(join(ws, 'README.md'), '# Old\n');
  const rewritten = await load('demo-write-readme--rewritten');
  expect(rewritten('', { workspace: ws }).pass).toBe(false);
  writeFileSync(join(ws, 'README.md'), '# New\n');
  expect(rewritten('', { workspace: ws }).pass).toBe(true);
  expect((await load('demo-write-readme--kept'))('', { workspace: ws }).pass).toBe(true);
});

test('agent definitions: every agent with the plugin, Claude Code without it on both-arm graders only', () => {
  const root = repo();
  const out = join(temp(), 'agents');
  const written = writeAgents(
    out,
    'demo',
    join(root, 'plugins', 'demo'),
    readCases(root).cases,
    ['claude', 'agy'],
    'login',
  );
  const defs = written.map((w) => ({
    label: w.label,
    def: JSON.parse(readFileSync(w.file, 'utf8')),
  }));
  const shared = defs.find((d) => d.label === 'with-1')?.def;
  expect(
    shared.variants.map((v: { label: string; auth: string }) => `${v.label}:${v.auth}`),
  ).toEqual(['claude-with-plugin:login', 'agy-with-plugin:login']);
  const without = defs.find((d) => d.label === 'without-1')?.def;
  expect(without.variants.map((v: { label: string }) => v.label)).toEqual([
    'claude-without-plugin',
  ]);
  expect(without.tests.map((t: { description: string }) => t.description)).toEqual([
    'negative-other',
  ]);
  // A case with a scaffold gets its own folder, built from its script.
  const behaviour = defs.find((d) => d.def.tests[0].description === 'demo-write-readme')?.def;
  expect(readFileSync(join(behaviour.variants[0].workingFolder, 'README.md'), 'utf8')).toBe(
    '# Old\n',
  );
});

const cli = (root: string, args: string[], env: Record<string, string> = {}) =>
  spawnSync(
    process.execPath,
    [join(import.meta.dirname, '..', 'scripts', 'sidecut-eval.ts'), root, ...args],
    {
      encoding: 'utf8',
      env: { ...process.env, ...env },
    },
  );

test('sidecut-eval asks for a tier before any agent cell, and never falls back when Agent Issue is missing', () => {
  const root = repo();
  expect(cli(root, ['--agents', 'claude']).stderr).toMatch(/Agent cells spend: add --auth login/);
  expect(cli(root, ['--auth', 'paid']).stderr).toMatch(/--auth takes login/);
  const dry = cli(root, ['--auth', 'login', '--dry-run']);
  expect(dry.status, dry.stderr).toBe(0);
  expect(dry.stdout).toMatch(/3 cases\. Free: 6 stand-in cells/);
  expect(dry.stdout).toMatch(/login: with-1/);
  const missing = cli(root, [], { AGENT_ISSUE_BIN: '/nonexistent/agent-issue' });
  expect(missing.status).toBe(1);
  expect(missing.stderr).toMatch(/nothing falls back to a paid run/);
});

test('sidecut-eval refuses a case Agent Issue cannot run, and keeps the plugin eval outside the profile', () => {
  const root = repo();
  put(root, 'evals/demo-status-trigger/graders/judge.md', '---\ntype: llm\n---\n');
  const r = cli(root, ['--dry-run']);
  expect(r.status).toBe(1);
  expect(r.stderr).toMatch(/judge\.md: Grader type llm can't run in Agent Issue/);
  const plain = repo('');
  const p = cli(plain, ['--auth', 'login']);
  expect(p.stderr).toMatch(/--auth, --agents and --smoke are for --runner agent-issue/);
});
