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
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { readCases } from '../src/server/eval/cases.ts';
import {
  AGENTS,
  type Agent,
  type PaidTier,
  writeAgents,
  writeFree,
} from '../src/server/eval/definition.ts';
import { repoSettings } from '../src/server/settings.ts';

const usage = `Usage: sidecut-eval [<repo>] [--auth login|api-key] [--agents claude,codex,agy] [--smoke]
                    [--runner agent-issue|claude] [--dry-run]

Runs the repo's evals/ cases. With the Sidecut profile they run in Agent Issue; otherwise, and with
--runner claude, in Claude Code's own plugin eval (which uses model credits).

  (no flags)   free: a good and a bad stand-in prove every case's graders. No model, no network.
  --auth       also run agent cells: login (each agent's signed-in plan, which counts toward its
               limits) or api-key (billed per token). Without --agents it means Claude Code.
  --agents     which agents, separated by commas: claude (with and without the plugin), codex, agy.
               Needs --auth.
  --smoke      run only the first case on each agent definition, as a check before a full run
  --dry-run    write the definitions and print what would run, starting nothing
  --runner     agent-issue or claude. claude is Claude Code's plugin eval, kept for one release in
               the Sidecut profile; extra arguments after -- go to it

The free run always comes first, and agent cells start only when it shows every grader can pass and
fail. A login cell that hits its plan's limit stops there; it never moves onto a key.`;

const argv = process.argv.slice(2);
const split = argv.indexOf('--');
const { positionals, values } = parseArgs({
  args: split >= 0 ? argv.slice(0, split) : argv,
  allowPositionals: true,
  options: {
    auth: { type: 'string' },
    agents: { type: 'string' },
    smoke: { type: 'boolean' },
    'dry-run': { type: 'boolean' },
    runner: { type: 'string' },
    help: { type: 'boolean' },
  },
});
const passThrough = split >= 0 ? argv.slice(split + 1) : [];
if (values.help) {
  console.log(usage);
  process.exit(0);
}
const fail = (message: string): never => {
  console.error(`sidecut-eval: ${message}`);
  process.exit(1);
};

const root = resolve(positionals[0] ?? '.');
// The one folder in plugins/ with a Claude Code manifest, so a repo that ships its plugin beside other
// work, under a package named after that work, runs it too.
const plugins = existsSync(join(root, 'plugins'))
  ? readdirSync(join(root, 'plugins')).filter((f) =>
      existsSync(join(root, 'plugins', f, '.claude-plugin', 'plugin.json')),
    )
  : [];
if (plugins.length !== 1) fail(`Expected one plugin in plugins/, found ${plugins.length}.`);
const name = plugins[0] as string;
const pluginDir = join(root, 'plugins', name);
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const output = join(root, 'eval-results', stamp);

const profile = repoSettings(root).profile;
const runner = values.runner ?? (profile === 'sidecut' ? 'agent-issue' : 'claude');
if (runner !== 'agent-issue' && runner !== 'claude') fail('--runner takes agent-issue or claude.');

if (runner === 'claude') {
  if (values.auth || values.agents || values.smoke)
    fail('--auth, --agents and --smoke are for --runner agent-issue.');
  if (passThrough.some((a) => ['--publish', '--publish-report'].includes(a.split('=')[0] ?? '')))
    fail('Development evals are not published.');
  if (profile === 'sidecut')
    console.error(
      'sidecut-eval: --runner claude is kept for this release only; the next one runs Agent Issue alone.',
    );
  mkdirSync(output, { recursive: true });
  const temporary = mkdtempSync(join(tmpdir(), 'eval-'));
  try {
    const staged = join(temporary, name);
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
    if (r.error) throw r.error;
    process.exitCode = r.status ?? 1;
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
} else {
  if (passThrough.length) fail('Arguments after -- are for --runner claude.');
  const tier = values.auth;
  if (tier !== undefined && tier !== 'login' && tier !== 'api-key')
    fail('--auth takes login (your plan) or api-key (billed per token).');
  if (values.agents && !tier)
    fail('Agent cells spend: add --auth login (your plan) or --auth api-key (billed per token).');
  const agents = (values.agents ?? (tier ? 'claude' : ''))
    .split(',')
    .map((a) => a.trim())
    .filter(Boolean);
  for (const a of agents)
    if (!AGENTS.includes(a as Agent)) fail(`--agents takes claude, codex and agy, got ${a}.`);

  const { cases, problems } = readCases(root);
  if (problems.length) {
    for (const p of problems) console.error(`${p.where}: ${p.message}`);
    fail(
      `${problems.length} eval case problem${problems.length === 1 ? '' : 's'} (EVAL_CASE). Fix them, then run again.`,
    );
  }
  if (!cases.length) fail('No eval cases in evals/.');
  mkdirSync(output, { recursive: true });
  const commit = spawnSync('git', ['-C', root, 'rev-parse', '--short', 'HEAD'], {
    encoding: 'utf8',
  });
  const at = commit.status === 0 ? ` at ${commit.stdout.trim()}` : '';

  const free = writeFree(join(output, 'free'), name, cases);
  const paid = tier
    ? writeAgents(
        join(output, 'agents'),
        name,
        pluginDir,
        cases,
        agents as Agent[],
        tier as PaidTier,
      )
    : [];
  console.log(
    `${cases.length} cases. Free: ${free.cells} stand-in cells${free.agentOnly ? ` (${free.agentOnly} graders read a reply or a folder, so only agents run them)` : ''}.`,
  );
  for (const w of paid)
    console.log(
      `${tier}: ${values.smoke ? 'first case of ' : ''}${w.label}, ${w.cells} agent cells (${w.file}).`,
    );
  if (values['dry-run']) process.exit(0);

  const bin = process.env.AGENT_ISSUE_BIN || 'agent-issue';
  const agentIssue = (args: string[]) => {
    const r = spawnSync(bin, args, { cwd: root, stdio: ['ignore', 'inherit', 'inherit'] });
    if (r.error)
      fail(
        `${bin} didn't start (${(r.error as NodeJS.ErrnoException).code ?? r.error.message}). Install Agent Issue so agent-issue is on your PATH, or set AGENT_ISSUE_BIN. Nothing ran, and nothing falls back to a paid run.`,
      );
    return r.status ?? 1;
  };

  // Free first: every good cell passes, and every grader fails on the bad stand-in.
  const results = join(output, 'free-results.json');
  const freeCode = agentIssue([
    'run',
    '--config',
    free.file,
    '--no-progress',
    '--no-table',
    '--output',
    results,
    '--description',
    `${name} evals: free stand-ins${at}`,
  ]);
  if (freeCode !== 0 && freeCode !== 100) fail(`agent-issue exited ${freeCode} on the free run.`);
  type Result = {
    variant: string;
    test: string;
    status: string;
    assertions: { metric?: string; pass: boolean }[];
  };
  const got: Result[] = JSON.parse(readFileSync(results, 'utf8')).results;
  const wrong: string[] = [];
  for (const r of got) {
    if (r.variant === 'good-stand-in' && r.status !== 'PASS')
      wrong.push(`${r.test}: the good stand-in ${r.status === 'ERROR' ? 'errored' : 'failed'}`);
    if (r.variant === 'bad-stand-in')
      for (const a of r.assertions)
        if (a.pass)
          wrong.push(
            `${r.test}: ${a.metric ?? 'a grader'} passed on the bad stand-in, so it can't tell`,
          );
  }
  if (wrong.length) {
    for (const w of wrong) console.error(w);
    fail(
      `The free run found ${wrong.length} grader${wrong.length === 1 ? '' : 's'} that can't tell right from wrong${paid.length ? ', so no agent cell started' : ''}.`,
    );
  }
  console.log(
    `Free: every grader passed on the good stand-in and failed on the bad one (${got.length} cells).`,
  );

  let code = 0;
  for (const [i, w] of paid.entries()) {
    const saved = join(output, `${w.label}-results.json`);
    const c = agentIssue([
      'run',
      '--config',
      w.file,
      '--auth',
      tier as string,
      '--no-progress',
      '--output',
      saved,
      ...(values.smoke ? ['--filter-first-n', '1'] : []),
      '--description',
      `${name} evals: ${tier} ${w.label}${at}`,
    ]);
    if (c !== 0 && c !== 100)
      fail(`agent-issue exited ${c} on ${w.label}; the runs after it didn't start.`);
    if (c === 100) code = 100;
    // A plan's usage limit ends the batch: the rest would only hit it again, and nothing moves onto a key.
    const limited = existsSync(saved)
      ? (
          JSON.parse(readFileSync(saved, 'utf8')).results as { status: string; error?: string }[]
        ).some(
          (r) =>
            r.status === 'ERROR' &&
            /rate.?limit|quota|usage limit|too many requests/i.test(r.error ?? ''),
        )
      : false;
    if (limited) {
      const rest = paid.slice(i + 1).map((x) => x.label);
      fail(
        `${w.label} hit a usage limit, so the batch stopped there.${rest.length ? ` Not started: ${rest.join(', ')}.` : ''} Rerun its errors with agent-issue rerun once the limit resets.`,
      );
    }
  }
  process.exitCode = code;
}
