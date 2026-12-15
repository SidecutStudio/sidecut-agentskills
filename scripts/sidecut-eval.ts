#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, extname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { readCases } from '../src/server/eval/cases.ts';
import {
  AGENTS,
  type Agent,
  buildScaffolds,
  type PaidTier,
  writeAgents,
  writeFree,
} from '../src/server/eval/definition.ts';
import { repoSettings } from '../src/server/settings.ts';

/** The file Windows would start for a command: a path as given, or a name on PATH, with PATHEXT. */
function findOnWindows(bin: string): string | undefined {
  // Like Windows: a name with an extension is the file; one without tries each of PATHEXT, so the
  // sh script npm puts beside agent-issue.cmd isn't taken for it.
  const exts = extname(bin) ? [''] : (process.env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD').split(';');
  const dirs = /[\\/]/.test(bin) ? [''] : (process.env.PATH ?? '').split(delimiter);
  for (const dir of dirs)
    for (const ext of exts) {
      const path = dir ? join(dir, bin + ext) : bin + ext;
      if (existsSync(path) && statSync(path).isFile()) return path;
    }
  return undefined;
}

/** Quotes one word for a cmd.exe command line. */
const cmdQuote = (word: string) =>
  /^[\w./:\\=@,+-]+$/.test(word) ? word : `"${word.replaceAll('"', '""')}"`;

const usage = `Usage: sidecut-eval [<repo>] [--auth login|api-key] [--agents claude,codex,agy] [--case <glob>]
                    [--smoke] [--dry-run] [--runner agent-issue|claude]

Runs the repo's evals/ cases in Agent Issue, free unless --auth says otherwise. --runner claude runs
Claude Code's own plugin eval instead, which uses model credits and takes its own options (such as
--case and --ablation) after the repo; it never starts without that flag.

  (no flags)   free: a good and a bad stand-in prove every case's tool_used graders. No model.
  --auth       also run agent cells: login (each agent's signed-in plan, which counts toward its
               limits) or api-key (billed per token). Without --agents it means Claude Code.
  --agents     which agents, separated by commas: claude (with and without the plugin), codex, agy.
               Needs --auth.
  --case       only the cases whose folder name matches the glob, such as "home-*"
  --smoke      run only the first case of each agent definition, as a check before a full run
  --dry-run    write the definitions and print what would run, starting nothing
  --runner     agent-issue (the default) or claude, which spends

The free run always comes first, and agent cells start only when it shows every grader can pass and
fail. A login cell that hits its plan's limit stops the batch there; it never moves onto a key.`;

const fail = (message: string): never => {
  console.error(`sidecut-eval: ${message}`);
  process.exit(1);
};

const argv = process.argv.slice(2);
if (argv.includes('--help') || argv.includes('-h')) {
  console.log(usage);
  process.exit(0);
}
// The repo comes first when it's given; everything after it is read by the runner.
const rootArg = argv[0] && !argv[0].startsWith('-') ? argv[0] : undefined;
const rest = rootArg ? argv.slice(1) : argv;
const root = resolve(rootArg ?? '.');
const at = rest.indexOf('--runner');
const runnerArg = at >= 0 ? rest[at + 1] : rest.find((a) => a.startsWith('--runner='))?.slice(9);
const others = rest.filter(
  (a, i) => !(i === at || (at >= 0 && i === at + 1) || a.startsWith('--runner=')),
);

// The one folder in plugins/ with a Claude Code manifest, so a repo that ships its plugin beside other
// work, under a package named after that work, runs it too.
const plugins = existsSync(join(root, 'plugins'))
  ? readdirSync(join(root, 'plugins')).filter((f) =>
      existsSync(join(root, 'plugins', f, '.claude-plugin', 'plugin.json')),
    )
  : [];
if (plugins.length !== 1) fail(`Expected one plugin in plugins/, found ${plugins.length}.`);
const folder = plugins[0] as string;
const pluginDir = join(root, 'plugins', folder);
// Skill names carry the manifest's name, which a host prefixes them with; the folder may differ.
const manifestName = (
  JSON.parse(readFileSync(join(pluginDir, '.claude-plugin', 'plugin.json'), 'utf8')) as {
    name?: unknown;
  }
).name;
const name = typeof manifestName === 'string' && manifestName ? manifestName : folder;
const skills = existsSync(join(pluginDir, 'skills'))
  ? readdirSync(join(pluginDir, 'skills'))
      .filter((s) => existsSync(join(pluginDir, 'skills', s, 'SKILL.md')))
      .map((s) => `${name}:${s}`)
  : [];
const output = join(root, 'eval-results', new Date().toISOString().replace(/[:.]/g, '-'));

const profile = repoSettings(root).profile;
if (at >= 0 && (runnerArg === undefined || runnerArg.startsWith('-')))
  fail('--runner needs agent-issue or claude.');
// Free first everywhere: a paid runner starts only when it's asked for by name.
const runner = runnerArg ?? 'agent-issue';
if (runner !== 'agent-issue' && runner !== 'claude') fail('--runner takes agent-issue or claude.');

/** Claude Code's own plugin eval on a staged copy of the plugin and its cases, as before 2.37.0. */
function runClaude(args: string[]) {
  const dry = args.includes('--dry-run');
  const passThrough = args.filter((a) => a !== '--dry-run');
  if (passThrough.some((a) => /^--(auth|agents|smoke)(=|$)/.test(a)))
    fail('--auth, --agents and --smoke are for --runner agent-issue.');
  if (passThrough.some((a) => ['--publish', '--publish-report'].includes(a.split('=')[0] ?? '')))
    fail('Development evals are not published.');
  if (profile === 'sidecut')
    console.error(
      'sidecut-eval: --runner claude is kept for this release only; the next one runs Agent Issue alone.',
    );
  console.error(
    'sidecut-eval: --runner claude runs Claude Code on model credits or plan usage for every case.',
  );
  if (dry) {
    console.log(`Would run: claude plugin eval <staged ${folder}> ${passThrough.join(' ')}`.trim());
    return;
  }
  mkdirSync(output, { recursive: true });
  const temporary = mkdtempSync(join(tmpdir(), 'eval-'));
  try {
    const staged = join(temporary, folder);
    cpSync(pluginDir, staged, { recursive: true });
    cpSync(join(root, 'evals'), join(staged, 'evals'), { recursive: true });
    const r = spawnSync(
      'claude',
      [
        'plugin',
        'eval',
        staged,
        '--output-dir',
        output,
        '--report',
        join(output, 'report.html'),
        ...passThrough,
        // The staged copy is this repo's own plugin, and a background or CI shell can't answer the
        // trust prompt, so the run asserts trust instead of stopping at it.
        '--trust-plugin',
        '--no-publish',
      ],
      { cwd: root, stdio: 'inherit' },
    );
    if (r.error) fail(`claude didn't start (${r.error.message}).`);
    process.exitCode = r.status ?? 1;
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}

const globRe = (glob: string) =>
  new RegExp(
    `^${glob
      .split('*')
      .map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
      .join('.*')}$`,
  );

type Result = {
  variant: string;
  test: string;
  status: string;
  error?: string;
  assertions: { metric?: string; pass: boolean; error?: boolean }[];
};
const results = (file: string): Result[] =>
  existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).results : [];

/** What the free run got wrong: a good cell that didn't pass, or a grader the bad stand-in passed. */
function freeProblems(got: Result[], expected: Map<string, string[]>): string[] {
  const wrong: string[] = [];
  const why = (r: Result) => (r.status === 'ERROR' ? `errored (${r.error ?? 'no reason'})` : '');
  const pending = new Set(
    [...expected.keys()].flatMap((name) =>
      ['good-stand-in', 'bad-stand-in'].map((v) => v + ': ' + name),
    ),
  );
  for (const r of got) {
    const key = r.variant + ': ' + r.test;
    if (!pending.delete(key)) wrong.push(key + ' is unexpected or duplicated');
    const metrics = expected.get(r.test);
    if (
      !Array.isArray(r.assertions) ||
      !metrics ||
      JSON.stringify(r.assertions.map((a) => a.metric).sort()) !== JSON.stringify(metrics)
    ) {
      wrong.push(key + ' has missing or unexpected graders');
      continue;
    }
    if (r.variant === 'good-stand-in' && r.assertions.some((a) => a.pass !== true || a.error))
      wrong.push(key + ' has a failed grader');
    if (r.variant === 'good-stand-in' && r.status !== 'PASS')
      wrong.push(`${r.test}: the good stand-in ${why(r) || 'failed'}`);
    if (r.variant === 'bad-stand-in') {
      if (r.status !== 'FAIL') wrong.push(`${r.test}: the bad stand-in ${why(r) || 'passed'}`);
      for (const a of r.assertions)
        if (a.pass !== false || a.error)
          wrong.push(
            `${r.test}: ${a.metric ?? 'a grader'} ${a.error ? "couldn't run" : 'passed'} on the bad stand-in, so it can't tell right from wrong`,
          );
    }
  }
  for (const key of pending) wrong.push('missing ' + key);
  if (!got.length) wrong.push('the free run saved no results');
  return wrong;
}

function runAgentIssue(args: string[]) {
  let values: Record<string, string | boolean | undefined> = {};
  try {
    ({ values } = parseArgs({
      args,
      options: {
        auth: { type: 'string' },
        agents: { type: 'string' },
        case: { type: 'string' },
        smoke: { type: 'boolean' },
        'dry-run': { type: 'boolean' },
      },
    }));
  } catch (e) {
    fail(`${(e as Error).message}. Options such as --ablation are for --runner claude.`);
  }
  const tier = values.auth as string | undefined;
  if (tier !== undefined && tier !== 'login' && tier !== 'api-key')
    fail('--auth takes login (your plan) or api-key (billed per token).');
  if (values.agents && !tier)
    fail('Agent cells spend: add --auth login (your plan) or --auth api-key (billed per token).');
  const agents = String(values.agents ?? (tier ? 'claude' : ''))
    .split(',')
    .map((a) => a.trim())
    .filter(Boolean);
  for (const a of agents)
    if (!AGENTS.includes(a as Agent)) fail(`--agents takes claude, codex and agy, got ${a}.`);

  const read = readCases(root);
  if (read.problems.length) {
    for (const p of read.problems) console.error(`${p.where}: ${p.message}`);
    fail(
      `${read.problems.length} eval case problem${read.problems.length === 1 ? '' : 's'} (EVAL_CASE). Fix them, then run again.`,
    );
  }
  const only = values.case ? globRe(String(values.case)) : null;
  const cases = only ? read.cases.filter((c) => only.test(c.name)) : read.cases;
  if (!cases.length)
    fail(only ? `No case matches --case ${values.case}.` : 'No eval cases in evals/.');
  mkdirSync(output, { recursive: true });
  const commit = spawnSync('git', ['-C', root, 'rev-parse', '--short', 'HEAD'], {
    encoding: 'utf8',
  });
  const commitNote = commit.status === 0 ? ` at ${commit.stdout.trim()}` : '';
  const paidPlan = (folders?: Map<string, string>) =>
    tier
      ? writeAgents(
          join(output, 'agents'),
          name,
          pluginDir,
          cases,
          agents as Agent[],
          tier as PaidTier,
          folders,
        )
      : [];

  const free = writeFree(join(output, 'free'), name, cases, skills);
  console.log(
    `${cases.length} cases. Free: ${free.cells} stand-in cells${free.agentOnly ? ` (${free.agentOnly} graders read a reply or a folder, so only agents run them)` : ''}.`,
  );
  if (values['dry-run']) {
    // No scaffold script runs on a dry run: those cases' definitions name no starting folder.
    for (const w of paidPlan())
      console.log(
        `${tier}: ${values.smoke ? 'first case of ' : ''}${w.label}, ${w.cells} agent cells (${w.file}).`,
      );
    return;
  }

  const bin = process.env.AGENT_ISSUE_BIN || 'agent-issue';
  const agentIssue = (runArgs: string[]) => {
    const stdio: ['ignore', 'inherit', 'inherit'] = ['ignore', 'inherit', 'inherit'];
    // npm installs agent-issue on Windows as a .cmd file, which only cmd.exe can start, and
    // cmd.exe doesn't say plainly when a command is missing, so find it first.
    const found = process.platform === 'win32' ? findOnWindows(bin) : bin;
    const r = !found
      ? { error: Object.assign(new Error('not found'), { code: 'ENOENT' }), status: null }
      : process.platform === 'win32'
        ? spawnSync([found, ...runArgs].map(cmdQuote).join(' '), { cwd: root, stdio, shell: true })
        : spawnSync(bin, runArgs, { cwd: root, stdio });
    if (r.error)
      fail(
        `${bin} didn't start (${(r.error as NodeJS.ErrnoException).code ?? r.error.message}). Install Agent Issue so agent-issue is on your PATH, or set AGENT_ISSUE_BIN. Nothing ran, and nothing falls back to a paid run.`,
      );
    return r.status ?? 1;
  };

  // Free first: every good cell passes, and on the bad stand-in every grader runs and fails.
  const freeOut = join(output, 'free-results.json');
  const freeCode = agentIssue([
    'run',
    '--config',
    free.file,
    '--no-progress',
    '--no-table',
    '--output',
    freeOut,
    '--description',
    `${name} evals: free stand-ins${commitNote}`,
  ]);
  if (freeCode !== 0 && freeCode !== 100) fail(`agent-issue exited ${freeCode} on the free run.`);
  const got = results(freeOut);
  const wrong = freeProblems(
    got,
    new Map(
      cases.map((c) => [
        c.name,
        c.graders
          .filter((g) => g.kind === 'tool_used')
          .map((g) => g.name)
          .sort(),
      ]),
    ),
  );
  if (wrong.length) {
    for (const w of wrong) console.error(w);
    fail(
      `The free run found ${wrong.length} problem${wrong.length === 1 ? '' : 's'}${tier ? ', so no agent cell started' : ''}.`,
    );
  }
  console.log(
    `Free: every grader passed on the good stand-in and failed on the bad one (${got.length} cells).`,
  );
  if (!tier) return;

  // Scaffold scripts run only now, once the graders are proven and a paid run is starting.
  let folders = new Map<string, string>();
  try {
    folders = buildScaffolds(cases);
  } catch (e) {
    fail((e as Error).message);
  }
  // Agent Issue copies each starting folder into its cells, so the folders go once the run ends.
  process.on('exit', () => {
    for (const dir of new Set([...folders.values()].map((d) => join(d, '..'))))
      rmSync(dir, { recursive: true, force: true });
  });
  const paid = paidPlan(folders);
  let code = 0;
  for (const [i, w] of paid.entries()) {
    const saved = join(output, `${w.label}-results.json`);
    console.log(
      `${tier}: ${values.smoke ? 'first case of ' : ''}${w.label}, ${w.cells} agent cells.`,
    );
    const c = agentIssue([
      'run',
      '--config',
      w.file,
      '--auth',
      tier as string,
      '--no-progress',
      '--output',
      saved,
      ...(w.repeat > 1 ? ['--repeat', String(w.repeat)] : []),
      ...(values.smoke ? ['--filter-first-n', '1'] : []),
      '--description',
      `${name} evals: ${tier} ${w.label}${commitNote}`,
    ]);
    if (c !== 0 && c !== 100)
      fail(`agent-issue exited ${c} on ${w.label}; the runs after it didn't start.`);
    if (c === 100) code = 100;
    // A plan's usage limit ends the batch: the rest would only hit it again, and nothing moves onto a key.
    const limited = results(saved).some(
      (r) =>
        r.status === 'ERROR' &&
        /rate.?limit|quota|usage limit|too many requests/i.test(r.error ?? ''),
    );
    if (limited) {
      const left = paid.slice(i + 1).map((x) => x.label);
      fail(
        `${w.label} hit a usage limit, so the batch stopped there.${left.length ? ` Not started: ${left.join(', ')}.` : ''} Rerun its errors with agent-issue rerun once the limit resets.`,
      );
    }
  }
  process.exitCode = code;
}

if (runner === 'claude') runClaude(others);
else runAgentIssue(others);
