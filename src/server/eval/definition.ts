// Agent Issue definitions for a repo's eval cases (cases.ts). The free one runs two stand-in Claude
// Codes that use no model: the good one calls the skills each case wants, the bad one calls none of
// them and calls the skills it forbids, so every grader is shown to pass and to fail. The agent ones
// run each case on Claude Code, Codex or agy, with the plugin and, for Claude Code, without it.
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { type EvalCase, type Grader, skillFor } from './cases.ts';

export type Agent = 'claude' | 'codex' | 'agy';
export const AGENTS: readonly Agent[] = ['claude', 'codex', 'agy'];
export type PaidTier = 'login' | 'api-key';

/** One definition file written for a run, and what it holds. */
export interface Written {
  file: string;
  label: string;
  cells: number;
}

// The checks every definition's graders call: the same tool_used, regex and file_exists rules
// Claude Code's own plugin eval applies, read from the cell Agent Issue recorded.
const CHECKS = String.raw`// Written by sidecut-eval. Each grader's check, from the cell Agent Issue recorded.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const verdict = (pass, reason) => ({ pass, score: pass ? 1 : 0, reason });

export const toolUsed = ({ tool, match, min, max }) => (_output, context) => {
  const re = new RegExp(match);
  const n = (context.toolCalls ?? []).filter(
    (c) => c.name === tool && !c.isError && re.test(JSON.stringify(c.input ?? {})),
  ).length;
  const want = max === undefined ? 'at least ' + min : min === max ? 'exactly ' + min : min + ' to ' + max;
  return verdict(n >= min && (max === undefined || n <= max), tool + ' input matched ' + JSON.stringify(match) + ' ' + n + ' time(s), wanted ' + want);
};

export const regex = ({ pattern, flags, contains, file }) => (output, context) => {
  let text = output ?? '';
  if (file) {
    if (!context.workspace) return verdict(false, 'No folder was recorded, so ' + file + " can't be read");
    const path = join(context.workspace, file);
    if (!existsSync(path)) return verdict(!contains, file + " doesn't exist");
    text = readFileSync(path, 'utf8');
  }
  const hit = new RegExp(pattern, flags).test(text);
  return verdict(hit === contains, (file ?? 'The reply') + (hit ? ' matches ' : ' does not match ') + JSON.stringify(pattern));
};

// * is any name, ** any path, ? one character.
const globRe = (glob) => {
  let s = '';
  for (let i = 0; i < glob.length; i++) {
    const ch = glob[i];
    if (ch === '*' && glob[i + 1] === '*') {
      s += '.*';
      i++;
    } else if (ch === '*') s += '[^/]*';
    else if (ch === '?') s += '[^/]';
    else s += /[.+^$(){}|[\]\\]/.test(ch) ? '\\' + ch : ch;
  }
  return new RegExp('^' + s + '$');
};

export const fileExists = ({ path, exists }) => (_output, context) => {
  if (!context.workspace) return verdict(false, 'No folder was recorded, so ' + path + " can't be looked for");
  const re = globRe(path);
  const found = readdirSync(context.workspace, { recursive: true })
    .map((f) => String(f).split('\\').join('/'))
    .filter((f) => !f.startsWith('.git/') && !f.startsWith('.agents/'))
    .some((f) => re.test(f));
  return verdict(found === exists, (found ? 'Found ' : 'No file matches ') + path);
};
`;

// A stand-in for claude -p ... --output-format stream-json --verbose.
const STANDIN = String.raw`#!/usr/bin/env node
// Written by sidecut-eval: a stand-in Claude Code that uses no model. It calls the skills
// standins.json lists for this case and mode (good or bad), then replies.
import { readFileSync } from 'node:fs';

const map = JSON.parse(readFileSync(process.env.STANDIN_MAP, 'utf8'));
const skills = map[process.env.STANDIN_CASE]?.[process.env.STANDIN] ?? [];
const out = (o) => process.stdout.write(JSON.stringify({ session_id: 'stand-in', parent_tool_use_id: null, ...o }) + '\n');
out({ type: 'system', subtype: 'init', tools: ['Skill'], model: 'stand-in', skills: [] });
skills.forEach((skill, i) => {
  const id = 'toolu_standin_' + i;
  out({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id, name: 'Skill', input: { skill } }] } });
  out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'Launching skill: ' + skill }] } });
});
const text = skills.length ? 'Stand-in used ' + skills.join(', ') + '.' : 'Stand-in used no skill.';
out({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text }] } });
out({ type: 'result', subtype: 'success', is_error: false, num_turns: skills.length + 1, duration_ms: 1, usage: { input_tokens: 0, output_tokens: 0 }, result: text });
`;

const safe = (s: string) => s.replace(/[^\w.-]+/g, '-');

function checkCall(g: Grader): string {
  if (g.kind === 'tool_used')
    return `toolUsed(${JSON.stringify({ tool: g.tool, match: g.match, min: g.min, max: g.max })})`;
  if (g.kind === 'regex')
    return `regex(${JSON.stringify({ pattern: g.pattern, flags: g.flags, contains: g.contains, file: g.file })})`;
  return `fileExists(${JSON.stringify({ path: g.path, exists: g.exists })})`;
}

/** Write each grader's check module and return its assertion. */
function assertion(out: string, c: EvalCase, g: Grader) {
  const file = `checks/${safe(c.name)}--${safe(g.name)}.mjs`;
  const fn = g.kind === 'tool_used' ? 'toolUsed' : g.kind === 'regex' ? 'regex' : 'fileExists';
  writeFileSync(
    join(out, file),
    `import { ${fn} } from '../checks.mjs';\n\nexport default ${checkCall(g)};\n`,
  );
  return { type: 'script', metric: g.name, value: `./${file}` };
}

const test = (c: EvalCase, assert: unknown[]) => ({
  description: c.name,
  vars: { case: c.name, request: c.request },
  metadata: { case: c.name, ...(c.tags.length ? { tags: c.tags.join(',') } : {}) },
  assert,
});

function prepare(out: string) {
  mkdirSync(join(out, 'checks'), { recursive: true });
  writeFileSync(join(out, 'checks.mjs'), CHECKS);
}

/**
 * The free definition: a good and a bad stand-in on every case's tool_used graders. Graders that
 * read a reply or a folder need a real agent, so they're left to the agent definitions and counted.
 */
export function writeFree(
  out: string,
  plugin: string,
  cases: EvalCase[],
): Written & { agentOnly: number } {
  prepare(out);
  const standins: Record<string, { good: string[]; bad: string[] }> = {};
  let agentOnly = 0;
  const tests = cases.map((c) => {
    const good = new Set<string>();
    const bad = new Set<string>();
    const assert = [];
    for (const g of c.graders) {
      if (g.kind !== 'tool_used') {
        agentOnly++;
        continue;
      }
      // cases.ts checked a stand-in skill exists for every tool_used grader.
      const skill = skillName(g);
      (g.min >= 1 ? good : bad).add(skill);
      assert.push(assertion(out, c, g));
    }
    standins[c.name] = { good: [...good], bad: [...bad] };
    return test(c, assert);
  });
  writeFileSync(join(out, 'standins.json'), `${JSON.stringify(standins, null, 2)}\n`);
  writeFileSync(join(out, 'standin.mjs'), STANDIN);
  chmodSync(join(out, 'standin.mjs'), 0o755);
  const variant = (mode: 'good' | 'bad') => ({
    label: `${mode}-stand-in`,
    type: 'claude',
    executable: './standin.mjs',
    auth: 'none',
    env: { STANDIN: mode, STANDIN_CASE: '{{case}}', STANDIN_MAP: join(out, 'standins.json') },
  });
  const def = {
    description: `${plugin} evals: free stand-ins`,
    prompts: ['{{request}}'],
    variants: [variant('good'), variant('bad')],
    tests,
  };
  const file = join(out, 'free.yaml');
  writeFileSync(file, `${JSON.stringify(def, null, 2)}\n`);
  return { file, label: 'free', cells: tests.length * 2, agentOnly };
}

function skillName(g: Extract<Grader, { kind: 'tool_used' }>): string {
  const name = skillFor(g.match);
  if (!name) throw new Error(`No stand-in skill matches ${g.match}`);
  return name;
}

/** Cases that can share one definition: an Agent Issue variant fixes its tools, turns and folder. */
function groups(cases: EvalCase[]): EvalCase[][] {
  const by = new Map<string, EvalCase[]>();
  for (const c of cases) {
    const key = JSON.stringify([
      [...c.allowedTools].sort(),
      c.maxTurns ?? null,
      c.scaffold ? c.name : null,
      c.runs,
    ]);
    by.set(key, [...(by.get(key) ?? []), c]);
  }
  return [...by.values()];
}

/** Build a case's starting folder by running its scaffold script in a fresh folder. */
function scaffold(out: string, c: EvalCase): string {
  const dir = join(out, 'folders', safe(c.name));
  mkdirSync(dir, { recursive: true });
  const r = spawnSync('bash', [join(c.dir, c.scaffold as string)], { cwd: dir, encoding: 'utf8' });
  if (r.status !== 0)
    throw new Error(`${c.name}'s ${c.scaffold} failed: ${(r.stderr || r.stdout || '').trim()}`);
  return dir;
}

function agentVariant(
  agent: Agent,
  tier: PaidTier,
  plugin: string | null,
  c: EvalCase,
  folder?: string,
) {
  const common = {
    auth: tier,
    ...(plugin ? { plugins: [plugin] } : {}),
    ...(folder ? { workingFolder: folder } : {}),
    timeout: 300,
    retry: { rateLimit: 2, backoff: 30 },
  };
  const arm = plugin ? 'with-plugin' : 'without-plugin';
  if (agent === 'claude')
    return {
      label: `claude-${arm}`,
      type: 'claude',
      ...common,
      ...(c.allowedTools.length ? { allowedTools: c.allowedTools } : {}),
      ...(c.maxTurns ? { maxTurns: c.maxTurns } : {}),
      keepWorkspace: false,
    };
  if (agent === 'codex')
    return {
      label: `codex-${arm}`,
      type: 'codex',
      ...common,
      ...(folder ? {} : { skipRepoCheck: true }),
    };
  return {
    label: `agy-${arm}`,
    type: 'antigravity',
    ...common,
    ...(c.maxTurns ? { maxTurns: c.maxTurns } : {}),
    maxTokens: 300000,
    skipPermissions: true,
    sandbox: true,
  };
}

/**
 * The agent definitions, one per group of cases that share tools, turns, folder and repeats: every
 * agent with the plugin on every grader, and Claude Code without it on the `both` graders only, as
 * Claude Code's plugin eval grades its two arms.
 */
export function writeAgents(
  out: string,
  plugin: string,
  pluginDir: string,
  cases: EvalCase[],
  agents: Agent[],
  tier: PaidTier,
): Written[] {
  prepare(out);
  const written: Written[] = [];
  groups(cases).forEach((group, i) => {
    const first = group[0] as EvalCase;
    const folder = first.scaffold ? scaffold(out, first) : undefined;
    const arms: {
      name: string;
      plugin: string | null;
      agents: Agent[];
      keep: (g: Grader) => boolean;
    }[] = [
      { name: 'with', plugin: pluginDir, agents, keep: () => true },
      ...(agents.includes('claude')
        ? [
            {
              name: 'without',
              plugin: null,
              agents: ['claude' as Agent],
              keep: (g: Grader) => g.arm === 'both',
            },
          ]
        : []),
    ];
    for (const arm of arms) {
      const tests = group
        .map((c) =>
          test(
            c,
            c.graders.filter(arm.keep).map((g) => assertion(out, c, g)),
          ),
        )
        .filter((t) => t.assert.length);
      if (!tests.length) continue;
      const def = {
        description: `${plugin} evals: ${tier} agents, ${arm.name} the plugin`,
        prompts: ['{{request}}'],
        variants: arm.agents.map((a) => agentVariant(a, tier, arm.plugin, first, folder)),
        tests,
      };
      const label = `${arm.name}-${i + 1}`;
      const file = join(out, `${label}.yaml`);
      writeFileSync(file, `${JSON.stringify(def, null, 2)}\n`);
      written.push({ file, label, cells: tests.length * arm.agents.length * first.runs });
    }
  });
  return written;
}
