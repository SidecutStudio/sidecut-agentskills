import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, expect, test } from 'vitest';
import { frontmatter, readCases, skillFor } from '../src/server/eval/cases.ts';
import { buildScaffolds, writeAgents, writeFree } from '../src/server/eval/definition.ts';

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

test('a grader naming one of the plugin’s own skills fails when that skill doesn’t exist', () => {
  const root = repo();
  put(root, 'plugins/demo/skills/demo-status/SKILL.md', '---\nname: demo-status\n---\n');
  put(root, 'plugins/demo/skills/demo-write/SKILL.md', '---\nname: demo-write\n---\n');
  expect(readCases(root).problems).toEqual([]);
  put(
    root,
    'evals/demo-status-trigger/graders/skill-fired.md',
    '---\ntype: tool_used\ntool: Skill\ninput_match: "demo:demo-staus"\nmin: 1\narm: with-only\n---\n',
  );
  put(
    root,
    'evals/demo-status-trigger/graders/other.md',
    '---\ntype: tool_used\ntool: Skill\ninput_match: "calendar:calendar-status"\nmin: 0\nmax: 0\n---\n',
  );
  expect(readCases(root).problems.map((p) => [p.where, p.message])).toEqual([
    [
      'evals/demo-status-trigger/graders/skill-fired.md',
      "demo:demo-staus isn't a skill of demo: plugins/*/skills has no folder by that name.",
    ],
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
    'demo-status-trigger': { good: ['demo:demo-status'], bad: ['demo:stand-in-other-skill'] },
    'demo-write-readme': { good: ['demo:demo-write'], bad: ['demo:stand-in-other-skill'] },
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
  const cases = readCases(root).cases;
  const written = writeAgents(
    out,
    'demo',
    join(root, 'plugins', 'demo'),
    cases,
    ['claude', 'agy'],
    'login',
    buildScaffolds(cases),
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

test('sidecut-eval refuses a case Agent Issue cannot run, and runs free outside the profile too', () => {
  const root = repo();
  put(root, 'evals/demo-status-trigger/graders/judge.md', '---\ntype: llm\n---\n');
  const r = cli(root, ['--dry-run']);
  expect(r.status).toBe(1);
  expect(r.stderr).toMatch(/judge\.md: Grader type llm can't run in Agent Issue/);
  const plain = repo('');
  const p = cli(plain, ['--runner', 'claude', '--auth', 'login']);
  expect(p.stderr).toMatch(/--auth, --agents and --smoke are for --runner agent-issue/);
  // No flag never reaches the paid runner, with or without the profile.
  const free = cli(plain, ['--dry-run']);
  expect(free.status, free.stderr).toBe(0);
  expect(free.stdout).toMatch(/Free: \d+ stand-in cells/);
  expect(free.stdout).not.toMatch(/claude plugin eval/);
});

/** A stand-in agent-issue: records its arguments and writes the --output results a run would. */
function fakeAgentIssue(dir: string) {
  const bin = join(dir, 'agent-issue');
  writeFileSync(
    bin,
    `#!/usr/bin/env node
const { appendFileSync, readFileSync, writeFileSync } = require('node:fs');
const a = process.argv.slice(2);
appendFileSync(process.env.FAKE_LOG, JSON.stringify(a) + '\\n');
const def = JSON.parse(readFileSync(a[a.indexOf('--config') + 1], 'utf8'));
const results = [];
for (const t of def.tests)
  for (const v of def.variants) {
    const good = v.label.startsWith('good');
    const limited = !v.label.endsWith('stand-in') && process.env.FAKE_LIMIT;
    const bad = v.label.startsWith('bad');
    results.push({
      variant: v.label,
      test: t.description,
      status: limited ? 'ERROR' : bad ? (process.env.FAKE_BAD_ERROR ? 'ERROR' : 'FAIL') : 'PASS',
      ...(limited ? { error: 'Rate limit reached' } : {}),
      assertions: t.assert.map((x, i) => ({ metric: x.metric, pass: good || (!bad && !limited) || (!!process.env.FAKE_BAD_PASS && i === 0) })),
    });
  }
if(process.env.FAKE_PARTIAL==='missing')results.pop();
 if(process.env.FAKE_PARTIAL==='duplicate')results[1]=results[0];
 if(process.env.FAKE_PARTIAL==='grader')results[1].assertions=[];
 writeFileSync(a[a.indexOf('--output') + 1], JSON.stringify({ results }));
process.exit(results.every((r) => r.status === 'PASS') ? 0 : 100);
`,
  );
  chmodSync(bin, 0o755);
  if (process.platform !== 'win32') return bin;
  // Windows starts a script through a .cmd file, as npm installs agent-issue there.
  const cmd = `${bin}.cmd`;
  writeFileSync(cmd, `@"${process.execPath}" "%~dp0agent-issue" %*\r\n`);
  return cmd;
}

test('sidecut-eval reads the free run: a clean split exits 0, a grader the bad stand-in passes stops the paid run', () => {
  const root = repo();
  const dir = temp();
  const log = join(dir, 'log');
  const env = { AGENT_ISSUE_BIN: fakeAgentIssue(dir), FAKE_LOG: log };
  const ok = cli(root, [], env);
  expect(ok.status, ok.stderr).toBe(0);
  expect(ok.stdout).toMatch(/Free: every grader passed on the good stand-in/);
  for (const mode of ['missing', 'duplicate', 'grader']) {
    const partial = cli(root, [], { ...env, FAKE_PARTIAL: mode });
    expect(partial.status).toBe(1);
    expect(partial.stderr).toMatch(/missing|duplicated/);
  }
  const leaky = cli(root, ['--auth', 'login'], { ...env, FAKE_BAD_PASS: '1' });
  expect(leaky.status).toBe(1);
  expect(leaky.stderr).toMatch(/passed on the bad stand-in, so it can't tell/);
  expect(leaky.stderr).toMatch(/so no agent cell started/);
  const errored = cli(root, [], { ...env, FAKE_BAD_ERROR: '1' });
  expect(errored.stderr).toMatch(/the bad stand-in errored/);
  // Only free runs reached agent-issue, and none of them named a tier.
  const calls = readFileSync(log, 'utf8')
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l) as string[]);
  expect(calls.every((c) => !c.includes('--auth'))).toBe(true);
});

test('sidecut-eval runs agent definitions with the tier and repeats, and stops the batch at a usage limit', () => {
  const root = repo();
  put(
    root,
    'evals/demo-status-trigger/prompt.md',
    '---\ntags: [trigger]\nruns: 3\nmax_turns: 6\nallowed_tools: [Read, Skill]\n---\nIs the demo plugin connected?\n',
  );
  const dir = temp();
  const log = join(dir, 'log');
  const env = { AGENT_ISSUE_BIN: fakeAgentIssue(dir), FAKE_LOG: log };
  const r = cli(root, ['--auth', 'login', '--case', 'demo-*'], env);
  expect(r.status, r.stderr).toBe(0);
  const calls = readFileSync(log, 'utf8')
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l) as string[]);
  const paid = calls.filter((c) => c.includes('--auth'));
  expect(paid.length).toBeGreaterThan(0);
  expect(paid.every((c) => c[c.indexOf('--auth') + 1] === 'login')).toBe(true);
  expect(paid.some((c) => c[c.indexOf('--repeat') + 1] === '3')).toBe(true);
  writeFileSync(log, '');
  const limited = cli(root, ['--auth', 'login'], { ...env, FAKE_LIMIT: '1' });
  expect(limited.status).toBe(1);
  expect(limited.stderr).toMatch(/hit a usage limit, so the batch stopped there\. Not started:/);
  const after = readFileSync(log, 'utf8')
    .trim()
    .split('\n')
    .filter((l) => l.includes('--auth'));
  expect(after.length).toBe(1);
});

test('the claude runner passes its own options through, and a dry run starts nothing', () => {
  const plain = repo('');
  const dry = cli(plain, [
    '--runner',
    'claude',
    '--case',
    'x-*',
    '--ablation',
    'none',
    '--dry-run',
  ]);
  expect(dry.status, dry.stderr).toBe(0);
  expect(dry.stdout).toMatch(
    /Would run: claude plugin eval <staged demo> --case x-\* --ablation none/,
  );
  expect(dry.stderr).toMatch(/runs Claude Code on model credits/);
  const sidecut = cli(repo(), ['--ablation', 'none']);
  expect(sidecut.status).toBe(1);
  expect(sidecut.stderr).toMatch(/Options such as --ablation are for --runner claude/);
});

test('Codex and agy skill reads count as the plugin skill, by folder name', async () => {
  const root = repo();
  const out = join(temp(), 'agents');
  writeAgents(
    out,
    'demo',
    join(root, 'plugins', 'demo'),
    readCases(root).cases,
    ['codex'],
    'login',
  );
  const fired = (
    await import(pathToFileURL(join(out, 'checks', 'demo-status-trigger--skill-fired.mjs')).href)
  ).default;
  expect(
    fired('', {
      toolCalls: [],
      skillsUsed: [{ name: 'demo-status', source: 'heuristic', isError: false }],
    }).pass,
  ).toBe(true);
  expect(
    fired('', {
      toolCalls: [],
      skillsUsed: [{ name: 'demo-other', source: 'heuristic', isError: false }],
    }).pass,
  ).toBe(false);
});

test('scaffolds run only for a paid run, outside the repo, without git variables or keys', () => {
  const root = repo();
  put(
    root,
    'evals/demo-write-readme/fixture.sh',
    'printf "# Old\\n" > README.md\nenv > "$SEEN_AT/env.txt"\npwd > "$SEEN_AT/where.txt"\n',
  );
  const dir = temp();
  const seenAt = temp();
  const log = join(dir, 'log');
  const env = {
    AGENT_ISSUE_BIN: fakeAgentIssue(dir),
    FAKE_LOG: log,
    GIT_DIR: '/x',
    DEMO_API_KEY: 'k',
    SEEN_AT: seenAt,
  };
  expect(cli(root, ['--auth', 'login', '--dry-run'], env).status).toBe(0);
  expect(existsSync(join(seenAt, 'where.txt'))).toBe(false);
  const r = cli(root, ['--auth', 'login'], env);
  expect(r.status, r.stderr).toBe(0);
  const where = readFileSync(join(seenAt, 'where.txt'), 'utf8').trim();
  expect(where.startsWith(root)).toBe(false);
  // Agent Issue copied the folder into its cells, so it's gone once the run ends.
  expect(existsSync(where)).toBe(false);
  const seen = readFileSync(join(seenAt, 'env.txt'), 'utf8');
  expect(seen).not.toMatch(/^GIT_DIR=/m);
  expect(seen).not.toMatch(/DEMO_API_KEY/);
});

test('frontmatter reads block lists and reports what it cannot read', () => {
  expect(frontmatter('---\nallowed_tools:\n  - Read\n  - Skill\nruns: 1\n---\nx')?.data).toEqual({
    allowed_tools: ['Read', 'Skill'],
    runs: 1,
  });
  expect(frontmatter('---\ninput_match: "\\x41"\n---\n')?.error).toMatch(
    /input_match can't be read/,
  );
  expect(skillFor('"skill":"demo:x"')).toBe('demo:x');
  const root = repo();
  put(root, 'evals/demo-status-trigger/prompt.md', '---\ntags: [trigger]\nRequest with no end');
  expect(readCases(root).problems.map((p) => p.message)).toContain(
    "prompt.md's frontmatter has no closing ---.",
  );
});

test('the bad stand-in calls the plugin’s other skills, and a forbidden skill once more than allowed', () => {
  const root = repo();
  put(
    root,
    'evals/demo-status-trigger/graders/at-most-once.md',
    '---\ntype: tool_used\ntool: Skill\ninput_match: "demo:demo-write"\nmin: 0\nmax: 1\narm: both\n---\n',
  );
  const out = join(temp(), 'free');
  writeFree(out, 'demo', readCases(root).cases, [
    'demo:demo-status',
    'demo:demo-write',
    'demo:demo-other',
  ]);
  const map = JSON.parse(readFileSync(join(out, 'standins.json'), 'utf8'));
  expect(map['demo-status-trigger']).toEqual({
    good: ['demo:demo-status'],
    bad: ['demo:demo-write', 'demo:demo-write', 'demo:demo-other'],
  });
  // An unclosed match that also takes a sibling's name passes on the bad stand-in, so it's caught.
  put(
    root,
    'evals/demo-status-trigger/graders/skill-fired.md',
    '---\ntype: tool_used\ntool: Skill\ninput_match: "demo:demo"\nmin: 1\narm: with-only\n---\n',
  );
  const broad = join(temp(), 'free');
  writeFree(broad, 'demo', readCases(root).cases, ['demo:demo', 'demo:demo-status']);
  expect(
    JSON.parse(readFileSync(join(broad, 'standins.json'), 'utf8'))['demo-status-trigger'].bad,
  ).toContain('demo:demo-status');
});
