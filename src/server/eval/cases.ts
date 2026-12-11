// A plugin repo's evals/ as data: each case's prompt, settings and graders, and every reason a case
// can't run in Agent Issue. `sidecut-eval` builds definitions from it, and the EVAL_CASE check runs
// the same reader, so a case that won't map fails `npm run check` with no Agent Issue installed.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

export type Arm = 'with-only' | 'both';

/** Claude Code's `tool_used`: count calls to `tool` whose JSON input matches `match`. */
export interface ToolGrader {
  kind: 'tool_used';
  name: string;
  tool: string;
  match: string;
  min: number;
  max?: number;
  arm: Arm;
}
/** `regex` on the last message or on a file the agent left. */
export interface RegexGrader {
  kind: 'regex';
  name: string;
  pattern: string;
  flags: string;
  /** Pass when the text matches (`contains`) or when it doesn't (`not_contains`). */
  contains: boolean;
  /** null: the last message; else a path in the folder the agent finished in. */
  file: string | null;
  arm: Arm;
}
/** `file_exists`: a glob in the folder the agent finished in. */
export interface FileGrader {
  kind: 'file_exists';
  name: string;
  path: string;
  exists: boolean;
  arm: Arm;
}
export type Grader = ToolGrader | RegexGrader | FileGrader;

export interface EvalCase {
  name: string;
  dir: string;
  request: string;
  tags: string[];
  runs: number;
  maxTurns?: number;
  allowedTools: string[];
  /** A script that builds the case's starting folder (`case.yaml` context.scaffold_script). */
  scaffold?: string;
  graders: Grader[];
}

export interface CaseProblem {
  /** The case folder, or the grader file, relative to the repo. */
  where: string;
  message: string;
}

/** One YAML flow scalar, list or map, as the case files write them. */
export function scalar(text: string): unknown {
  const s = text.trim();
  if (s === '' || s === '~' || s === 'null') return s === '' ? '' : null;
  if (s.startsWith("'") && s.endsWith("'") && s.length >= 2)
    return s.slice(1, -1).replace(/''/g, "'");
  if (s.startsWith('"') && s.endsWith('"') && s.length >= 2) return JSON.parse(s);
  if (s.startsWith('[') && s.endsWith(']'))
    return splitFlow(s.slice(1, -1))
      .map(scalar)
      .filter((x) => x !== '');
  if (s.startsWith('{') && s.endsWith('}'))
    return Object.fromEntries(
      splitFlow(s.slice(1, -1)).map((kv) => {
        const i = kv.indexOf(':');
        return [kv.slice(0, i).trim(), scalar(kv.slice(i + 1))];
      }),
    );
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  if (s === 'true' || s === 'false') return s === 'true';
  return s;
}

/** Split a flow list or map's inside on commas outside quotes and brackets. */
function splitFlow(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote = '';
  let cur = '';
  for (const ch of s) {
    if (quote) {
      if (ch === quote) quote = '';
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '[' || ch === '{') depth++;
    else if (ch === ']' || ch === '}') depth--;
    else if (ch === ',' && depth === 0) {
      out.push(cur);
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out;
}

/**
 * A Markdown file's `---` frontmatter as flat keys, and the text after it. Values are flow scalars,
 * lists or maps, or a block list (`key:` then `- item` lines). A value it can't read is an error
 * naming the key; text with no closed frontmatter is null.
 */
export function frontmatter(
  text: string,
): { data: Record<string, unknown>; body: string; error?: string } | null {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) return null;
  const data: Record<string, unknown> = {};
  let list: unknown[] | null = null;
  for (const line of (m[1] ?? '').split(/\r?\n/)) {
    if (/^\s*(#|$)/.test(line)) continue;
    const item = /^\s*-\s+(.*)$/.exec(line) ?? /^\s*-$/.exec(line);
    if (item && list) {
      try {
        list.push(scalar(item[1] ?? ''));
      } catch (e) {
        return { data, body: '', error: `a list item can't be read: ${(e as Error).message}` };
      }
      continue;
    }
    const i = line.indexOf(':');
    if (i <= 0 || /^\s/.test(line)) continue;
    const key = line.slice(0, i).trim();
    const raw = line.slice(i + 1);
    list = null;
    if (!raw.trim()) {
      list = [];
      data[key] = list;
      continue;
    }
    try {
      data[key] = scalar(raw);
    } catch (e) {
      return { data, body: '', error: `${key} can't be read: ${(e as Error).message}` };
    }
  }
  return { data, body: (m[2] ?? '').trim() };
}

/** The `scaffold_script` a case.yaml names under `context:`, if any. */
function scaffoldOf(text: string): string | undefined {
  const m = /^context:\s*\n(?:[ \t]+.*\n)*?[ \t]+scaffold_script:\s*(.+)$/m.exec(text);
  const v = m?.[1] ? scalar(m[1]) : undefined;
  return typeof v === 'string' && v ? v : undefined;
}

function validRegex(p: string, flags = ''): string | null {
  try {
    new RegExp(p, flags);
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

/**
 * The skill name a stand-in calls so `match` matches its Skill input, `{"skill":"<name>"}`. A
 * pattern written over the input's JSON (`"skill"\s*:\s*"x:y"`) and a plain name both work; a
 * pattern ending in `:` (any skill of a plugin) gets a placeholder skill.
 */
export function skillFor(match: string): string | null {
  const literal = match
    .replace(/^"skill"(\\s\*)?:(\\s\*)?"/, '')
    .replace(/"$/, '')
    .replace(/\\(.)/g, '$1');
  if (/[\\^$*+?()[\]{}|]/.test(literal)) return null;
  const name = literal.endsWith(':') ? `${literal}stand-in` : literal;
  try {
    return new RegExp(match).test(JSON.stringify({ skill: name })) ? name : null;
  } catch {
    return null;
  }
}

/**
 * The plugin's own skills as `<name>:<folder>`, from the one plugin under `plugins/`, so a grader
 * that names one that doesn't exist fails before any run. null when there is no plugin with a
 * skills folder to check against, such as sidecut-evals' copies.
 */
function ownSkills(root: string): { plugin: string; skills: Set<string> } | null {
  const plugins = join(root, 'plugins');
  if (!existsSync(plugins)) return null;
  const found = readdirSync(plugins).filter((f) =>
    existsSync(join(plugins, f, '.claude-plugin', 'plugin.json')),
  );
  if (found.length !== 1) return null;
  const dir = join(plugins, found[0] as string);
  const skillsDir = join(dir, 'skills');
  if (!existsSync(skillsDir)) return null;
  let manifest: { name?: unknown };
  try {
    manifest = JSON.parse(readFileSync(join(dir, '.claude-plugin', 'plugin.json'), 'utf8'));
  } catch {
    // The manifest checks report an unreadable plugin.json; this check just stands aside.
    return null;
  }
  const plugin = typeof manifest.name === 'string' && manifest.name ? manifest.name : found[0];
  const skills = new Set(
    readdirSync(skillsDir)
      .filter((s) => existsSync(join(skillsDir, s, 'SKILL.md')))
      .map((s) => `${plugin}:${s}`),
  );
  return { plugin: plugin as string, skills };
}

function readGrader(
  data: Record<string, unknown>,
  name: string,
  where: string,
  problems: CaseProblem[],
  own: { plugin: string; skills: Set<string> } | null,
): Grader | null {
  const bad = (message: string) => {
    problems.push({ where, message });
    return null;
  };
  const arm = data.arm ?? 'with-only';
  if (arm !== 'with-only' && arm !== 'both')
    return bad(`arm must be with-only or both, got ${String(arm)}.`);
  if (data.type === 'tool_used') {
    if (data.tool !== 'Skill')
      return bad(`A tool_used grader must be on the Skill tool, got ${String(data.tool)}.`);
    if (typeof data.input_match !== 'string' || !data.input_match)
      return bad('A tool_used grader needs input_match.');
    const err = validRegex(data.input_match);
    if (err) return bad(`input_match isn't a regular expression: ${err}`);
    const min = data.min ?? 1;
    const max = data.max;
    if (typeof min !== 'number' || (max !== undefined && typeof max !== 'number'))
      return bad('min and max must be numbers.');
    if (max !== undefined && max < min) return bad(`max (${max}) is below min (${min}).`);
    const skill = skillFor(data.input_match);
    if (!skill)
      return bad(
        `No skill name matches input_match ${data.input_match}, so a stand-in can't prove this grader. Match a skill name, such as "plugin:skill".`,
      );
    // A stand-in calls whatever name the grader gives, so a misspelled skill would pass every free run.
    if (
      own &&
      skill.startsWith(`${own.plugin}:`) &&
      !skill.endsWith(':stand-in') &&
      !own.skills.has(skill)
    )
      return bad(
        `${skill} isn't a skill of ${own.plugin}: plugins/*/skills has no folder by that name.`,
      );
    return {
      kind: 'tool_used',
      name,
      tool: 'Skill',
      match: data.input_match,
      min,
      ...(max !== undefined ? { max } : {}),
      arm,
    };
  }
  if (data.type === 'regex') {
    if (typeof data.pattern !== 'string' || !data.pattern)
      return bad('A regex grader needs pattern.');
    const flags = typeof data.flags === 'string' ? data.flags : '';
    if (!/^[imsu]*$/.test(flags))
      return bad(`regex flags must be from i, m, s and u, got ${flags}.`);
    const err = validRegex(data.pattern, flags);
    if (err) return bad(`pattern isn't a regular expression: ${err}`);
    const match = data.match ?? 'contains';
    if (match !== 'contains' && match !== 'not_contains')
      return bad(`match must be contains or not_contains, got ${String(match)}.`);
    const target = data.target ?? 'last_message';
    let file: string | null = null;
    if (target !== 'last_message') {
      const t = target as Record<string, unknown>;
      if (
        !t ||
        typeof t !== 'object' ||
        t.source !== 'file' ||
        typeof t.path !== 'string' ||
        !t.path
      )
        return bad('target must be last_message or { source: file, path: <file> }.');
      file = t.path;
    }
    return {
      kind: 'regex',
      name,
      pattern: data.pattern,
      flags,
      contains: match === 'contains',
      file,
      arm,
    };
  }
  if (data.type === 'file_exists') {
    if (typeof data.path !== 'string' || !data.path) return bad('A file_exists grader needs path.');
    const exists = data.exists ?? true;
    if (typeof exists !== 'boolean') return bad('exists must be true or false.');
    return { kind: 'file_exists', name, path: data.path, exists, arm };
  }
  return bad(
    `Grader type ${String(data.type)} can't run in Agent Issue. Use tool_used on Skill, regex or file_exists.`,
  );
}

/** Every case under `<root>/evals`, and what stops any of them from running in Agent Issue. */
export function readCases(root: string): { cases: EvalCase[]; problems: CaseProblem[] } {
  const evals = join(root, 'evals');
  const cases: EvalCase[] = [];
  const problems: CaseProblem[] = [];
  if (!existsSync(evals)) return { cases, problems };
  const own = ownSkills(root);
  for (const name of readdirSync(evals).sort()) {
    const dir = join(evals, name);
    if (!statSync(dir).isDirectory()) continue;
    const where = `evals/${name}`;
    const promptFile = join(dir, 'prompt.md');
    // EVAL_PROMPT and EVAL_GRADERS report a missing prompt or graders folder.
    if (!existsSync(promptFile)) continue;
    const prompt = frontmatter(readFileSync(promptFile, 'utf8'));
    // EVAL_PROMPT reports a prompt.md that doesn't start with frontmatter; this one has an open block.
    if (!prompt) {
      if (readFileSync(promptFile, 'utf8').startsWith('---'))
        problems.push({ where, message: "prompt.md's frontmatter has no closing ---." });
      continue;
    }
    if (prompt.error) {
      problems.push({ where: `${where}/prompt.md`, message: `Frontmatter: ${prompt.error}.` });
      continue;
    }
    const before = problems.length;
    const d = prompt.data;
    const tags = Array.isArray(d.tags) ? d.tags.map(String) : [];
    const allowed = Array.isArray(d.allowed_tools) ? d.allowed_tools.map(String) : [];
    const runs = d.runs ?? 1;
    const maxTurns = d.max_turns;
    if (typeof runs !== 'number' || runs < 1 || !Number.isInteger(runs))
      problems.push({ where, message: 'runs must be a whole number from 1.' });
    if (maxTurns !== undefined && (typeof maxTurns !== 'number' || maxTurns < 1))
      problems.push({ where, message: 'max_turns must be a number from 1.' });
    if (!prompt.body)
      problems.push({ where, message: 'prompt.md has no request after its frontmatter.' });
    let scaffold: string | undefined;
    const overlay = join(dir, 'case.yaml');
    if (existsSync(overlay)) {
      scaffold = scaffoldOf(readFileSync(overlay, 'utf8'));
      if (scaffold && !existsSync(join(dir, scaffold)))
        problems.push({
          where: `${where}/case.yaml`,
          message: `scaffold_script ${scaffold} doesn't exist.`,
        });
    }
    const graders: Grader[] = [];
    const gdir = join(dir, 'graders');
    const files = existsSync(gdir)
      ? readdirSync(gdir)
          .filter((f) => f.endsWith('.md'))
          .sort()
      : [];
    for (const f of files) {
      const gwhere = `${where}/graders/${f}`;
      const g = frontmatter(readFileSync(join(gdir, f), 'utf8'));
      if (!g || g.error) {
        problems.push({
          where: gwhere,
          message: g?.error ? `Frontmatter: ${g.error}.` : 'Grader has no frontmatter.',
        });
        continue;
      }
      const grader = readGrader(g.data, f.replace(/\.md$/, ''), gwhere, problems, own);
      if (grader) graders.push(grader);
    }
    if (files.length && !graders.some((g) => g.kind === 'tool_used'))
      problems.push({
        where,
        message: 'No tool_used grader on Skill, so a free run has nothing to prove for this case.',
      });
    if (problems.length > before) continue;
    cases.push({
      name,
      dir,
      request: prompt.body,
      tags,
      runs: runs as number,
      ...(typeof maxTurns === 'number' ? { maxTurns } : {}),
      allowedTools: allowed,
      ...(scaffold ? { scaffold } : {}),
      graders,
    });
  }
  return { cases, problems };
}
