#!/usr/bin/env node

// scripts/sidecut-eval.ts
import { spawnSync as spawnSync3 } from "node:child_process";
import {
  cpSync,
  existsSync as existsSync3,
  mkdirSync as mkdirSync3,
  mkdtempSync as mkdtempSync2,
  readdirSync as readdirSync3,
  readFileSync as readFileSync3,
  rmSync,
  statSync as statSync2
} from "node:fs";
import { tmpdir as tmpdir2 } from "node:os";
import { delimiter, extname, join as join4, resolve } from "node:path";
import { parseArgs } from "node:util";

// src/server/eval/cases.ts
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
function scalar(text) {
  const s = text.trim();
  if (s === "" || s === "~" || s === "null") return s === "" ? "" : null;
  if (s.startsWith("'") && s.endsWith("'") && s.length >= 2)
    return s.slice(1, -1).replace(/''/g, "'");
  if (s.startsWith('"') && s.endsWith('"') && s.length >= 2) return JSON.parse(s);
  if (s.startsWith("[") && s.endsWith("]"))
    return splitFlow(s.slice(1, -1)).map(scalar).filter((x) => x !== "");
  if (s.startsWith("{") && s.endsWith("}"))
    return Object.fromEntries(
      splitFlow(s.slice(1, -1)).map((kv) => {
        const i = kv.indexOf(":");
        return [kv.slice(0, i).trim(), scalar(kv.slice(i + 1))];
      })
    );
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  if (s === "true" || s === "false") return s === "true";
  return s;
}
function splitFlow(s) {
  const out = [];
  let depth = 0;
  let quote = "";
  let cur = "";
  for (const ch of s) {
    if (quote) {
      if (ch === quote) quote = "";
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === "[" || ch === "{") depth++;
    else if (ch === "]" || ch === "}") depth--;
    else if (ch === "," && depth === 0) {
      out.push(cur);
      cur = "";
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out;
}
function frontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) return null;
  const data = {};
  let list = null;
  for (const line of (m[1] ?? "").split(/\r?\n/)) {
    if (/^\s*(#|$)/.test(line)) continue;
    const item = /^\s*-\s+(.*)$/.exec(line) ?? /^\s*-$/.exec(line);
    if (item && list) {
      try {
        list.push(scalar(item[1] ?? ""));
      } catch (e) {
        return { data, body: "", error: `a list item can't be read: ${e.message}` };
      }
      continue;
    }
    const i = line.indexOf(":");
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
      return { data, body: "", error: `${key} can't be read: ${e.message}` };
    }
  }
  return { data, body: (m[2] ?? "").trim() };
}
function scaffoldOf(text) {
  const m = /^context:\s*\n(?:[ \t]+.*\n)*?[ \t]+scaffold_script:\s*(.+)$/m.exec(text);
  const v = m?.[1] ? scalar(m[1]) : void 0;
  return typeof v === "string" && v ? v : void 0;
}
function validRegex(p, flags = "") {
  try {
    new RegExp(p, flags);
    return null;
  } catch (e) {
    return e.message;
  }
}
function skillFor(match) {
  const literal = match.replace(/^"skill"(\\s\*)?:(\\s\*)?"/, "").replace(/"$/, "").replace(/\\(.)/g, "$1");
  if (/[\\^$*+?()[\]{}|]/.test(literal)) return null;
  const name2 = literal.endsWith(":") ? `${literal}stand-in` : literal;
  try {
    return new RegExp(match).test(JSON.stringify({ skill: name2 })) ? name2 : null;
  } catch {
    return null;
  }
}
function ownSkills(root2) {
  const plugins2 = join(root2, "plugins");
  if (!existsSync(plugins2)) return null;
  const found = readdirSync(plugins2).filter(
    (f) => existsSync(join(plugins2, f, ".claude-plugin", "plugin.json"))
  );
  if (found.length !== 1) return null;
  const dir = join(plugins2, found[0]);
  const skillsDir = join(dir, "skills");
  if (!existsSync(skillsDir)) return null;
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(join(dir, ".claude-plugin", "plugin.json"), "utf8"));
  } catch {
    return null;
  }
  const plugin = typeof manifest.name === "string" && manifest.name ? manifest.name : found[0];
  const skills2 = new Set(
    readdirSync(skillsDir).filter((s) => existsSync(join(skillsDir, s, "SKILL.md"))).map((s) => `${plugin}:${s}`)
  );
  return { plugin, skills: skills2 };
}
function readGrader(data, name2, where, problems, own) {
  const bad = (message) => {
    problems.push({ where, message });
    return null;
  };
  const arm = data.arm ?? "with-only";
  if (arm !== "with-only" && arm !== "both")
    return bad(`arm must be with-only or both, got ${String(arm)}.`);
  if (data.type === "tool_used") {
    if (data.tool !== "Skill")
      return bad(`A tool_used grader must be on the Skill tool, got ${String(data.tool)}.`);
    if (typeof data.input_match !== "string" || !data.input_match)
      return bad("A tool_used grader needs input_match.");
    const err = validRegex(data.input_match);
    if (err) return bad(`input_match isn't a regular expression: ${err}`);
    const min = data.min ?? 1;
    const max = data.max;
    if (typeof min !== "number" || max !== void 0 && typeof max !== "number")
      return bad("min and max must be numbers.");
    if (max !== void 0 && max < min) return bad(`max (${max}) is below min (${min}).`);
    const skill = skillFor(data.input_match);
    if (!skill)
      return bad(
        `No skill name matches input_match ${data.input_match}, so a stand-in can't prove this grader. Match a skill name, such as "plugin:skill".`
      );
    if (own && skill.startsWith(`${own.plugin}:`) && !skill.endsWith(":stand-in") && !own.skills.has(skill))
      return bad(
        `${skill} isn't a skill of ${own.plugin}: plugins/*/skills has no folder by that name.`
      );
    return {
      kind: "tool_used",
      name: name2,
      tool: "Skill",
      match: data.input_match,
      min,
      ...max !== void 0 ? { max } : {},
      arm
    };
  }
  if (data.type === "regex") {
    if (typeof data.pattern !== "string" || !data.pattern)
      return bad("A regex grader needs pattern.");
    const flags = typeof data.flags === "string" ? data.flags : "";
    if (!/^[imsu]*$/.test(flags))
      return bad(`regex flags must be from i, m, s and u, got ${flags}.`);
    const err = validRegex(data.pattern, flags);
    if (err) return bad(`pattern isn't a regular expression: ${err}`);
    const match = data.match ?? "contains";
    if (match !== "contains" && match !== "not_contains")
      return bad(`match must be contains or not_contains, got ${String(match)}.`);
    const target = data.target ?? "last_message";
    let file = null;
    if (target !== "last_message") {
      const t = target;
      if (!t || typeof t !== "object" || t.source !== "file" || typeof t.path !== "string" || !t.path)
        return bad("target must be last_message or { source: file, path: <file> }.");
      file = t.path;
    }
    return {
      kind: "regex",
      name: name2,
      pattern: data.pattern,
      flags,
      contains: match === "contains",
      file,
      arm
    };
  }
  if (data.type === "file_exists") {
    if (typeof data.path !== "string" || !data.path) return bad("A file_exists grader needs path.");
    const exists = data.exists ?? true;
    if (typeof exists !== "boolean") return bad("exists must be true or false.");
    return { kind: "file_exists", name: name2, path: data.path, exists, arm };
  }
  return bad(
    `Grader type ${String(data.type)} can't run in Agent Issue. Use tool_used on Skill, regex or file_exists.`
  );
}
function readCases(root2) {
  const evals = join(root2, "evals");
  const cases = [];
  const problems = [];
  if (!existsSync(evals)) return { cases, problems };
  const own = ownSkills(root2);
  for (const name2 of readdirSync(evals).sort()) {
    const dir = join(evals, name2);
    if (!statSync(dir).isDirectory()) continue;
    const where = `evals/${name2}`;
    const promptFile = join(dir, "prompt.md");
    if (!existsSync(promptFile)) continue;
    const prompt = frontmatter(readFileSync(promptFile, "utf8"));
    if (!prompt) {
      if (readFileSync(promptFile, "utf8").startsWith("---"))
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
    if (typeof runs !== "number" || runs < 1 || !Number.isInteger(runs))
      problems.push({ where, message: "runs must be a whole number from 1." });
    if (maxTurns !== void 0 && (typeof maxTurns !== "number" || maxTurns < 1))
      problems.push({ where, message: "max_turns must be a number from 1." });
    if (!prompt.body)
      problems.push({ where, message: "prompt.md has no request after its frontmatter." });
    let scaffold;
    const overlay = join(dir, "case.yaml");
    if (existsSync(overlay)) {
      scaffold = scaffoldOf(readFileSync(overlay, "utf8"));
      if (scaffold && !existsSync(join(dir, scaffold)))
        problems.push({
          where: `${where}/case.yaml`,
          message: `scaffold_script ${scaffold} doesn't exist.`
        });
    }
    const graders = [];
    const gdir = join(dir, "graders");
    const files = existsSync(gdir) ? readdirSync(gdir).filter((f) => f.endsWith(".md")).sort() : [];
    for (const f of files) {
      const gwhere = `${where}/graders/${f}`;
      const g = frontmatter(readFileSync(join(gdir, f), "utf8"));
      if (!g || g.error) {
        problems.push({
          where: gwhere,
          message: g?.error ? `Frontmatter: ${g.error}.` : "Grader has no frontmatter."
        });
        continue;
      }
      const grader = readGrader(g.data, f.replace(/\.md$/, ""), gwhere, problems, own);
      if (grader) graders.push(grader);
    }
    if (files.length && !graders.some((g) => g.kind === "tool_used"))
      problems.push({
        where,
        message: "No tool_used grader on Skill, so a free run has nothing to prove for this case."
      });
    if (problems.length > before) continue;
    cases.push({
      name: name2,
      dir,
      request: prompt.body,
      tags,
      runs,
      ...typeof maxTurns === "number" ? { maxTurns } : {},
      allowedTools: allowed,
      ...scaffold ? { scaffold } : {},
      graders
    });
  }
  return { cases, problems };
}

// src/server/eval/definition.ts
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join as join2 } from "node:path";
var AGENTS = ["claude", "codex", "agy"];
var CHECKS = String.raw`// Written by sidecut-eval. Each grader's check, from the cell Agent Issue recorded.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const verdict = (pass, reason) => ({ pass, score: pass ? 1 : 0, reason });

// Claude Code records each skill as a Skill tool call. Codex and agy have no Skill tool: Agent Issue
// records the skills they read in skillsUsed, by folder name, so those count as the plugin's skill.
export const toolUsed = ({ tool, match, min, max, plugin }) => (_output, context) => {
  const re = new RegExp(match);
  const calls = (context.toolCalls ?? []).filter((c) => c.name === tool && !c.isError);
  const inputs = calls.length
    ? calls.map((c) => c.input ?? {})
    : tool === 'Skill'
      ? [...new Map((context.skillsUsed ?? []).filter((s) => !s.isError).map((s) => [s.name, s])).values()]
          .map((s) => ({ skill: s.name.includes(':') || !plugin ? s.name : plugin + ':' + s.name }))
      : [];
  const n = inputs.filter((input) => re.test(JSON.stringify(input))).length;
  const want = max === undefined ? 'at least ' + min : min === max ? 'exactly ' + min : min + ' to ' + max;
  return verdict(n >= min && (max === undefined || n <= max), tool + ' input matched ' + JSON.stringify(match) + ' ' + n + ' time(s), wanted ' + want);
};

export const regex = ({ pattern, flags, contains, file }) => (output, context) => {
  let text = output ?? '';
  if (file) {
    if (!context.workspace) return verdict(false, 'No folder was recorded, so ' + file + " can't be read");
    const path = join(context.workspace, file);
    if (!existsSync(path)) return verdict(false, file + " doesn't exist");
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
    if (ch === '*' && glob[i + 1] === '*' && glob[i + 2] === '/') {
      s += '(?:.*/)?';
      i += 2;
    } else if (ch === '*' && glob[i + 1] === '*') {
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
  const found = readdirSync(context.workspace, { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile())
    .map((d) => relative(context.workspace, join(d.parentPath, d.name)).split('\\').join('/'))
    .filter((f) => !f.startsWith('.git/') && !f.startsWith('.agents/'))
    .some((f) => re.test(f));
  return verdict(found === exists, (found ? 'Found ' : 'No file matches ') + path);
};
`;
var STANDIN = String.raw`#!/usr/bin/env node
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
var safe = (s) => s.replace(/[^\w.-]+/g, "-");
function checkCall(g, plugin) {
  if (g.kind === "tool_used")
    return `toolUsed(${JSON.stringify({ tool: g.tool, match: g.match, min: g.min, max: g.max, plugin })})`;
  if (g.kind === "regex")
    return `regex(${JSON.stringify({ pattern: g.pattern, flags: g.flags, contains: g.contains, file: g.file })})`;
  return `fileExists(${JSON.stringify({ path: g.path, exists: g.exists })})`;
}
function assertion(out, plugin, c, g) {
  const file = `checks/${safe(c.name)}--${safe(g.name)}.mjs`;
  const fn = g.kind === "tool_used" ? "toolUsed" : g.kind === "regex" ? "regex" : "fileExists";
  writeFileSync(
    join2(out, file),
    `import { ${fn} } from '../checks.mjs';

export default ${checkCall(g, plugin)};
`
  );
  return { type: "script", metric: g.name, value: `./${file}` };
}
var test = (c, assert) => ({
  description: c.name,
  vars: { case: c.name, request: c.request },
  metadata: { case: c.name, ...c.tags.length ? { tags: c.tags.join(",") } : {} },
  assert
});
function prepare(out) {
  mkdirSync(join2(out, "checks"), { recursive: true });
  writeFileSync(join2(out, "checks.mjs"), CHECKS);
}
function writeFree(out, plugin, cases, skills2 = []) {
  prepare(out);
  const standins = {};
  let agentOnly = 0;
  const tests = cases.map((c) => {
    const good = /* @__PURE__ */ new Map();
    const bad = /* @__PURE__ */ new Map();
    const more = (skill, n) => bad.set(skill, Math.max(bad.get(skill) ?? 0, n));
    const assert = [];
    for (const g of c.graders) {
      if (g.kind !== "tool_used") {
        agentOnly++;
        continue;
      }
      const skill = skillName(g);
      if (g.min >= 1) {
        good.set(skill, Math.max(good.get(skill) ?? 0, g.min));
        if (!skill.endsWith(":stand-in")) {
          const siblings = skills2.filter((s) => s !== skill);
          const owner = skill.includes(":") ? skill.slice(0, skill.indexOf(":")) : plugin;
          for (const s of siblings.length ? siblings : [`${owner}:stand-in-other-skill`])
            more(s, 1);
        }
      } else more(skill, (g.max ?? 0) + 1);
      assert.push(assertion(out, plugin, c, g));
    }
    standins[c.name] = {
      good: [...good].flatMap(([skill, n]) => Array(n).fill(skill)),
      // A sibling the case wants is never a wrong answer.
      bad: [...bad].filter(([skill]) => !good.has(skill)).flatMap(([skill, n]) => Array(n).fill(skill))
    };
    return test(c, assert);
  });
  writeFileSync(join2(out, "standins.json"), `${JSON.stringify(standins, null, 2)}
`);
  writeFileSync(join2(out, "standin.mjs"), STANDIN);
  chmodSync(join2(out, "standin.mjs"), 493);
  const variant = (mode) => ({
    label: `${mode}-stand-in`,
    type: "claude",
    executable: "./standin.mjs",
    auth: "none",
    env: { STANDIN: mode, STANDIN_CASE: "{{case}}", STANDIN_MAP: join2(out, "standins.json") }
  });
  const def = {
    description: `${plugin} evals: free stand-ins`,
    prompts: ["{{request}}"],
    variants: [variant("good"), variant("bad")],
    tests
  };
  const file = join2(out, "free.yaml");
  writeFileSync(file, `${JSON.stringify(def, null, 2)}
`);
  return { file, label: "free", cells: tests.length * 2, repeat: 1, agentOnly };
}
function skillName(g) {
  const name2 = skillFor(g.match);
  if (!name2) throw new Error(`No stand-in skill matches ${g.match}`);
  return name2;
}
function groups(cases) {
  const by = /* @__PURE__ */ new Map();
  for (const c of cases) {
    const key = JSON.stringify([
      [...c.allowedTools].sort(),
      c.maxTurns ?? null,
      c.scaffold ? c.name : null,
      c.runs
    ]);
    by.set(key, [...by.get(key) ?? [], c]);
  }
  return [...by.values()];
}
function buildScaffolds(cases) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([k]) => !k.startsWith("GIT_") && !/KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL/i.test(k)
    )
  );
  const base = mkdtempSync(join2(tmpdir(), "eval-folders-"));
  const folders = /* @__PURE__ */ new Map();
  for (const c of cases) {
    if (!c.scaffold) continue;
    const dir = join2(base, safe(c.name));
    mkdirSync(dir, { recursive: true });
    const r = spawnSync("bash", [join2(c.dir, c.scaffold)], { cwd: dir, env, encoding: "utf8" });
    if (r.status !== 0)
      throw new Error(`${c.name}'s ${c.scaffold} failed: ${(r.stderr || r.stdout || "").trim()}`);
    folders.set(c.name, dir);
  }
  return folders;
}
function agentVariant(agent, tier, plugin, c, folder2) {
  const common = {
    auth: tier,
    ...plugin ? { plugins: [plugin] } : {},
    ...folder2 ? { workingFolder: folder2 } : {},
    timeout: 300,
    retry: { rateLimit: 2, backoff: 30 }
  };
  const arm = plugin ? "with-plugin" : "without-plugin";
  if (agent === "claude")
    return {
      label: `claude-${arm}`,
      type: "claude",
      ...common,
      ...c.allowedTools.length ? { allowedTools: c.allowedTools } : {},
      ...c.maxTurns ? { maxTurns: c.maxTurns } : {},
      keepWorkspace: false
    };
  if (agent === "codex")
    return {
      label: `codex-${arm}`,
      type: "codex",
      ...common,
      ...folder2 ? {} : { skipRepoCheck: true }
    };
  return {
    label: `agy-${arm}`,
    type: "antigravity",
    ...common,
    ...c.maxTurns ? { maxTurns: c.maxTurns } : {},
    maxTokens: 3e5,
    skipPermissions: true,
    sandbox: true
  };
}
function writeAgents(out, plugin, pluginDir2, cases, agents, tier, folders = /* @__PURE__ */ new Map()) {
  prepare(out);
  const written = [];
  groups(cases).forEach((group, i) => {
    const first = group[0];
    const folder2 = folders.get(first.name);
    const arms = [
      { name: "with", plugin: pluginDir2, agents, keep: () => true },
      ...agents.includes("claude") ? [
        {
          name: "without",
          plugin: null,
          agents: ["claude"],
          keep: (g) => g.arm === "both"
        }
      ] : []
    ];
    for (const arm of arms) {
      const tests = group.map(
        (c) => test(
          c,
          c.graders.filter(arm.keep).map((g) => assertion(out, plugin, c, g))
        )
      ).filter((t) => t.assert.length);
      if (!tests.length) continue;
      const def = {
        description: `${plugin} evals: ${tier} agents, ${arm.name} the plugin`,
        prompts: ["{{request}}"],
        variants: arm.agents.map((a) => agentVariant(a, tier, arm.plugin, first, folder2)),
        tests
      };
      const label = `${arm.name}-${i + 1}`;
      const file = join2(out, `${label}.yaml`);
      writeFileSync(file, `${JSON.stringify(def, null, 2)}
`);
      written.push({
        file,
        label,
        cells: tests.length * arm.agents.length * first.runs,
        repeat: first.runs
      });
    }
  });
  return written;
}

// src/server/settings.ts
import { spawnSync as spawnSync2 } from "node:child_process";
import { existsSync as existsSync2, mkdirSync as mkdirSync2, readdirSync as readdirSync2, readFileSync as readFileSync2, writeFileSync as writeFileSync2 } from "node:fs";
import { dirname, isAbsolute, join as join3 } from "node:path";

// src/server/sidecut-profile.ts
var SOLO_FILE = ".solo/config.toml";
var SOLO_LEGACY_FILE = "solo-workflow.toml";
var SOLO_START = "<!-- solo-workflow:start -->";
var SOLO_END = "<!-- solo-workflow:end -->";
var soloBlockFor = (file) => `${SOLO_START}
## Sidecut Solo

Follow \`${file}\`. Use the relevant Solo skill, or \`solo\` to route the request.
${SOLO_END}`;
var SOLO_BLOCK = soloBlockFor(SOLO_FILE);
var SOLO_LEGACY_BLOCK = soloBlockFor(SOLO_LEGACY_FILE);
var SIDECUT_SETTINGS = {
  org: "SidecutStudio",
  authorName: "Sidecut Studio",
  authorUrl: "https://sidecut.dev",
  homepage: "https://sidecut.dev",
  prefix: "sidecut-",
  marketplace: "SidecutStudio/sidecut-plugins",
  ci: "sidecut",
  license: "MIT",
  brandColor: "#FF6B00",
  brand: "Sidecut",
  workflow: "solo",
  houseStyle: "",
  voice: "",
  namespace: ""
};
var SIDECUT_OWNER = SIDECUT_SETTINGS.org;

// src/server/settings.ts
var DEFAULTS = {
  profile: "",
  org: "",
  authorName: "",
  authorUrl: "",
  homepage: "",
  prefix: "",
  marketplace: "",
  ci: "hosted",
  license: "MIT",
  brandColor: "#3B82F6",
  brand: "",
  workflow: "",
  houseStyle: "",
  voice: "",
  namespace: ""
};
var PROFILES = {
  sidecut: SIDECUT_SETTINGS
};
var REPO_FILE = ".agentskills.json";
var KEYS = Object.keys(DEFAULTS);
function cleanSettings(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return {};
  const out = {};
  for (const key of KEYS) {
    const v = value[key];
    if (typeof v === "string") out[key] = v;
  }
  return out;
}
function readInput(path) {
  if (!existsSync2(path)) return null;
  try {
    return cleanSettings(JSON.parse(readFileSync2(path, "utf8")));
  } catch {
    throw new Error(`${path} isn't valid JSON.`);
  }
}
function mergeSettings(...layers) {
  let out = { ...DEFAULTS };
  for (const layer of layers) {
    if (!layer) continue;
    if (layer.profile) {
      const profile2 = PROFILES[layer.profile];
      if (!profile2)
        throw new Error(
          `Unknown profile "${layer.profile}". Known: ${Object.keys(PROFILES).join(", ")}.`
        );
      out = { ...out, ...profile2, profile: layer.profile };
    }
    for (const key of KEYS) {
      const v = layer[key];
      if (key !== "profile" && v !== void 0) out[key] = v;
    }
  }
  if (out.ci !== "hosted" && out.ci !== "sidecut")
    throw new Error(`CI mode "${out.ci}" must be hosted or sidecut.`);
  if (!["", "sidecut", "agentskills"].includes(out.namespace))
    throw new Error(`Namespace "${out.namespace}" must be empty, sidecut or agentskills.`);
  if (out.workflow !== "" && out.workflow !== "solo")
    throw new Error(`Workflow "${out.workflow}" must be empty or solo.`);
  if (out.marketplace && !/^[\w.-]+\/[\w.-]+$/.test(out.marketplace))
    throw new Error(
      `Marketplace "${out.marketplace}" must be owner/repo, or empty for the plugin's own repo.`
    );
  if (out.prefix && !/^[a-z0-9]+(-[a-z0-9]+)*-$/.test(out.prefix))
    throw new Error(
      `Prefix "${out.prefix}" must be lowercase kebab-case ending in a hyphen, such as acme-.`
    );
  return out;
}
function readRepoSettings(root2) {
  return readInput(join3(root2, REPO_FILE));
}
function inferRepoSettings(root2) {
  const plugins2 = join3(root2, "plugins");
  const ids = existsSync2(plugins2) ? readdirSync2(plugins2).filter((n) => n !== ".DS_Store") : [];
  for (const id of ids) {
    try {
      const manifest = JSON.parse(
        readFileSync2(join3(plugins2, id, ".claude-plugin", "plugin.json"), "utf8")
      );
      const owner2 = /^https:\/\/github\.com\/([\w.-]+)\//.exec(
        String(manifest.repository ?? "")
      )?.[1];
      if (!owner2) continue;
      if (owner2 === SIDECUT_OWNER) return { profile: "sidecut" };
      const check = join3(root2, ".github", "workflows", "check.yml");
      const picker = existsSync2(check) && readFileSync2(check, "utf8").includes("/pick-runner@");
      return cleanSettings({
        org: owner2,
        authorName: manifest.author?.name,
        authorUrl: manifest.author?.url,
        homepage: manifest.homepage,
        ci: picker ? "sidecut" : "hosted"
      });
    } catch {
    }
  }
  const remote = spawnSync2("git", ["remote", "get-url", "origin"], {
    cwd: root2,
    encoding: "utf8",
    env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")))
  });
  const owner = /github\.com[/:]([\w.-]+)\//.exec(remote.stdout ?? "")?.[1];
  if (remote.status === 0 && owner === SIDECUT_OWNER) return { profile: "sidecut" };
  return {};
}
function repoSettings(root2) {
  const settings = mergeSettings(readRepoSettings(root2) ?? inferRepoSettings(root2));
  if (!settings.namespace) settings.namespace = namespaceInRepo(root2);
  return settings;
}
var active = mergeSettings();
var QUESTIONS = [
  {
    key: "org",
    ask: "Which GitHub user or organization will hold your plugin repos?",
    default: ""
  },
  { key: "authorName", ask: "Whose name goes in the manifests and the licence?", default: "" },
  { key: "authorUrl", ask: "The author's web address, if any?", default: "" },
  {
    key: "homepage",
    ask: "Your plugins' homepage, if any? Empty uses each repo's GitHub page.",
    default: ""
  },
  {
    key: "prefix",
    ask: 'A prefix in front of every plugin id, such as "acme-" for acme-notes, or none (the usual answer)?',
    default: DEFAULTS.prefix
  },
  {
    key: "marketplace",
    ask: "Where do people install your plugins from: each plugin's own repo (leave empty, the usual answer), or a shared marketplace repo, as owner/repo?",
    default: DEFAULTS.marketplace
  },
  {
    key: "license",
    ask: "The template ships the MIT licence. Keep it? For another, keep MIT now and swap the LICENSE file in after scaffolding.",
    default: DEFAULTS.license
  },
  {
    key: "ci",
    ask: 'CI runs on GitHub-hosted ubuntu-24.04 runners ("hosted"). Keep that?',
    default: DEFAULTS.ci
  },
  {
    key: "houseStyle",
    ask: "Which house style should your plugins follow: Agentskills' own (leave empty), Agentskills' own with your changes, or your own guide (give its path or URL)?",
    default: DEFAULTS.houseStyle
  },
  {
    key: "voice",
    ask: "Which voice should their docs and skills be written in: the template's VOICE.md (leave empty), that one adapted, or your own guide (give its path or URL)?",
    default: DEFAULTS.voice
  }
];
var SETTING_ARRIVALS = {
  org: { version: 1, release: "2.0.0" },
  authorName: { version: 1, release: "2.0.0" },
  authorUrl: { version: 1, release: "2.0.0" },
  homepage: { version: 1, release: "2.0.0" },
  prefix: { version: 1, release: "2.0.0" },
  marketplace: { version: 1, release: "2.0.0" },
  license: { version: 1, release: "2.0.0" },
  ci: { version: 1, release: "2.0.0" },
  houseStyle: { version: 1, release: "2.0.0" },
  voice: { version: 1, release: "2.0.0" }
};
var SETTINGS_VERSION = Math.max(
  ...Object.values(SETTING_ARRIVALS).map((a) => a?.version ?? 1)
);
var NAMESPACE_FILES = [".gitignore", "AGENTS.md", "SECURITY.md", "tests/setup.ts"];
function namespaceInRepo(root2) {
  const plugins2 = join3(root2, "plugins");
  const hooks = existsSync2(plugins2) ? readdirSync2(plugins2).map((id) => join3("plugins", id, "hooks", "post-tool-use-skill-log.mjs")) : [];
  let older = false;
  for (const file of [...NAMESPACE_FILES, ...hooks]) {
    const path = join3(root2, file);
    if (!existsSync2(path)) continue;
    let text = "";
    try {
      text = readFileSync2(path, "utf8");
    } catch {
      continue;
    }
    if (/^(?:<!--|#|\/\/) agentskills:start |\benv\.AGENTSKILLS_SKILL_LOG\b|process\.env\.AGENTSKILLS_SKILL_LOG\b/m.test(
      text
    ))
      return "agentskills";
    if (/^(?:<!--|#|\/\/) sidecut:start |\benv\.SIDECUT_SKILL_LOG\b|process\.env\.SIDECUT_SKILL_LOG\b/m.test(
      text
    ))
      older = true;
  }
  return older ? "sidecut" : "";
}

// scripts/sidecut-eval.ts
function findOnWindows(bin) {
  const exts = extname(bin) ? [""] : (process.env.PATHEXT ?? ".COM;.EXE;.BAT;.CMD").split(";");
  const dirs = /[\\/]/.test(bin) ? [""] : (process.env.PATH ?? "").split(delimiter);
  for (const dir of dirs)
    for (const ext of exts) {
      const path = dir ? join4(dir, bin + ext) : bin + ext;
      if (existsSync3(path) && statSync2(path).isFile()) return path;
    }
  return void 0;
}
var cmdQuote = (word) => /^[\w./:\\=@,+-]+$/.test(word) ? word : `"${word.replaceAll('"', '""')}"`;
var usage = `Usage: sidecut-eval [<repo>] [--auth login|api-key] [--agents claude,codex,agy] [--case <glob>]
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
var fail = (message) => {
  console.error(`sidecut-eval: ${message}`);
  process.exit(1);
};
var argv = process.argv.slice(2);
if (argv.includes("--help") || argv.includes("-h")) {
  console.log(usage);
  process.exit(0);
}
var rootArg = argv[0] && !argv[0].startsWith("-") ? argv[0] : void 0;
var rest = rootArg ? argv.slice(1) : argv;
var root = resolve(rootArg ?? ".");
var at = rest.indexOf("--runner");
var runnerArg = at >= 0 ? rest[at + 1] : rest.find((a) => a.startsWith("--runner="))?.slice(9);
var others = rest.filter(
  (a, i) => !(i === at || at >= 0 && i === at + 1 || a.startsWith("--runner="))
);
var plugins = existsSync3(join4(root, "plugins")) ? readdirSync3(join4(root, "plugins")).filter(
  (f) => existsSync3(join4(root, "plugins", f, ".claude-plugin", "plugin.json"))
) : [];
if (plugins.length !== 1) fail(`Expected one plugin in plugins/, found ${plugins.length}.`);
var folder = plugins[0];
var pluginDir = join4(root, "plugins", folder);
var manifestName = JSON.parse(readFileSync3(join4(pluginDir, ".claude-plugin", "plugin.json"), "utf8")).name;
var name = typeof manifestName === "string" && manifestName ? manifestName : folder;
var skills = existsSync3(join4(pluginDir, "skills")) ? readdirSync3(join4(pluginDir, "skills")).filter((s) => existsSync3(join4(pluginDir, "skills", s, "SKILL.md"))).map((s) => `${name}:${s}`) : [];
var output = join4(root, "eval-results", (/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-"));
var profile = repoSettings(root).profile;
if (at >= 0 && (runnerArg === void 0 || runnerArg.startsWith("-")))
  fail("--runner needs agent-issue or claude.");
var runner = runnerArg ?? "agent-issue";
if (runner !== "agent-issue" && runner !== "claude") fail("--runner takes agent-issue or claude.");
function runClaude(args) {
  const dry = args.includes("--dry-run");
  const passThrough = args.filter((a) => a !== "--dry-run");
  if (passThrough.some((a) => /^--(auth|agents|smoke)(=|$)/.test(a)))
    fail("--auth, --agents and --smoke are for --runner agent-issue.");
  if (passThrough.some((a) => ["--publish", "--publish-report"].includes(a.split("=")[0] ?? "")))
    fail("Development evals are not published.");
  if (profile === "sidecut")
    console.error(
      "sidecut-eval: --runner claude is kept for this release only; the next one runs Agent Issue alone."
    );
  console.error(
    "sidecut-eval: --runner claude runs Claude Code on model credits or plan usage for every case."
  );
  if (dry) {
    console.log(`Would run: claude plugin eval <staged ${folder}> ${passThrough.join(" ")}`.trim());
    return;
  }
  mkdirSync3(output, { recursive: true });
  const temporary = mkdtempSync2(join4(tmpdir2(), "eval-"));
  try {
    const staged = join4(temporary, folder);
    cpSync(pluginDir, staged, { recursive: true });
    cpSync(join4(root, "evals"), join4(staged, "evals"), { recursive: true });
    const r = spawnSync3(
      "claude",
      [
        "plugin",
        "eval",
        staged,
        "--output-dir",
        output,
        "--report",
        join4(output, "report.html"),
        ...passThrough,
        // The staged copy is this repo's own plugin, and a background or CI shell can't answer the
        // trust prompt, so the run asserts trust instead of stopping at it.
        "--trust-plugin",
        "--no-publish"
      ],
      { cwd: root, stdio: "inherit" }
    );
    if (r.error) fail(`claude didn't start (${r.error.message}).`);
    process.exitCode = r.status ?? 1;
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}
var globRe = (glob) => new RegExp(
  `^${glob.split("*").map((p) => p.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`
);
var results = (file) => existsSync3(file) ? JSON.parse(readFileSync3(file, "utf8")).results : [];
function freeProblems(got, expected) {
  const wrong = [];
  const why = (r) => r.status === "ERROR" ? `errored (${r.error ?? "no reason"})` : "";
  const pending = new Set(
    [...expected.keys()].flatMap(
      (name2) => ["good-stand-in", "bad-stand-in"].map((v) => v + ": " + name2)
    )
  );
  for (const r of got) {
    const key = r.variant + ": " + r.test;
    if (!pending.delete(key)) wrong.push(key + " is unexpected or duplicated");
    const metrics = expected.get(r.test);
    if (!Array.isArray(r.assertions) || !metrics || JSON.stringify(r.assertions.map((a) => a.metric).sort()) !== JSON.stringify(metrics)) {
      wrong.push(key + " has missing or unexpected graders");
      continue;
    }
    if (r.variant === "good-stand-in" && r.assertions.some((a) => a.pass !== true || a.error))
      wrong.push(key + " has a failed grader");
    if (r.variant === "good-stand-in" && r.status !== "PASS")
      wrong.push(`${r.test}: the good stand-in ${why(r) || "failed"}`);
    if (r.variant === "bad-stand-in") {
      if (r.status !== "FAIL") wrong.push(`${r.test}: the bad stand-in ${why(r) || "passed"}`);
      for (const a of r.assertions)
        if (a.pass !== false || a.error)
          wrong.push(
            `${r.test}: ${a.metric ?? "a grader"} ${a.error ? "couldn't run" : "passed"} on the bad stand-in, so it can't tell right from wrong`
          );
    }
  }
  for (const key of pending) wrong.push("missing " + key);
  if (!got.length) wrong.push("the free run saved no results");
  return wrong;
}
function runAgentIssue(args) {
  let values = {};
  try {
    ({ values } = parseArgs({
      args,
      options: {
        auth: { type: "string" },
        agents: { type: "string" },
        case: { type: "string" },
        smoke: { type: "boolean" },
        "dry-run": { type: "boolean" }
      }
    }));
  } catch (e) {
    fail(`${e.message}. Options such as --ablation are for --runner claude.`);
  }
  const tier = values.auth;
  if (tier !== void 0 && tier !== "login" && tier !== "api-key")
    fail("--auth takes login (your plan) or api-key (billed per token).");
  if (values.agents && !tier)
    fail("Agent cells spend: add --auth login (your plan) or --auth api-key (billed per token).");
  const agents = String(values.agents ?? (tier ? "claude" : "")).split(",").map((a) => a.trim()).filter(Boolean);
  for (const a of agents)
    if (!AGENTS.includes(a)) fail(`--agents takes claude, codex and agy, got ${a}.`);
  const read = readCases(root);
  if (read.problems.length) {
    for (const p of read.problems) console.error(`${p.where}: ${p.message}`);
    fail(
      `${read.problems.length} eval case problem${read.problems.length === 1 ? "" : "s"} (EVAL_CASE). Fix them, then run again.`
    );
  }
  const only = values.case ? globRe(String(values.case)) : null;
  const cases = only ? read.cases.filter((c) => only.test(c.name)) : read.cases;
  if (!cases.length)
    fail(only ? `No case matches --case ${values.case}.` : "No eval cases in evals/.");
  mkdirSync3(output, { recursive: true });
  const commit = spawnSync3("git", ["-C", root, "rev-parse", "--short", "HEAD"], {
    encoding: "utf8"
  });
  const commitNote = commit.status === 0 ? ` at ${commit.stdout.trim()}` : "";
  const paidPlan = (folders2) => tier ? writeAgents(
    join4(output, "agents"),
    name,
    pluginDir,
    cases,
    agents,
    tier,
    folders2
  ) : [];
  const free = writeFree(join4(output, "free"), name, cases, skills);
  console.log(
    `${cases.length} cases. Free: ${free.cells} stand-in cells${free.agentOnly ? ` (${free.agentOnly} graders read a reply or a folder, so only agents run them)` : ""}.`
  );
  if (values["dry-run"]) {
    for (const w of paidPlan())
      console.log(
        `${tier}: ${values.smoke ? "first case of " : ""}${w.label}, ${w.cells} agent cells (${w.file}).`
      );
    return;
  }
  const bin = process.env.AGENT_ISSUE_BIN || "agent-issue";
  const agentIssue = (runArgs) => {
    const stdio = ["ignore", "inherit", "inherit"];
    const found = process.platform === "win32" ? findOnWindows(bin) : bin;
    const r = !found ? { error: Object.assign(new Error("not found"), { code: "ENOENT" }), status: null } : process.platform === "win32" ? spawnSync3([found, ...runArgs].map(cmdQuote).join(" "), { cwd: root, stdio, shell: true }) : spawnSync3(bin, runArgs, { cwd: root, stdio });
    if (r.error)
      fail(
        `${bin} didn't start (${r.error.code ?? r.error.message}). Install Agent Issue so agent-issue is on your PATH, or set AGENT_ISSUE_BIN. Nothing ran, and nothing falls back to a paid run.`
      );
    return r.status ?? 1;
  };
  const freeOut = join4(output, "free-results.json");
  const freeCode = agentIssue([
    "run",
    "--config",
    free.file,
    "--no-progress",
    "--no-table",
    "--output",
    freeOut,
    "--description",
    `${name} evals: free stand-ins${commitNote}`
  ]);
  if (freeCode !== 0 && freeCode !== 100) fail(`agent-issue exited ${freeCode} on the free run.`);
  const got = results(freeOut);
  const wrong = freeProblems(
    got,
    new Map(
      cases.map((c) => [
        c.name,
        c.graders.filter((g) => g.kind === "tool_used").map((g) => g.name).sort()
      ])
    )
  );
  if (wrong.length) {
    for (const w of wrong) console.error(w);
    fail(
      `The free run found ${wrong.length} problem${wrong.length === 1 ? "" : "s"}${tier ? ", so no agent cell started" : ""}.`
    );
  }
  console.log(
    `Free: every grader passed on the good stand-in and failed on the bad one (${got.length} cells).`
  );
  if (!tier) return;
  let folders = /* @__PURE__ */ new Map();
  try {
    folders = buildScaffolds(cases);
  } catch (e) {
    fail(e.message);
  }
  process.on("exit", () => {
    for (const dir of new Set([...folders.values()].map((d) => join4(d, ".."))))
      rmSync(dir, { recursive: true, force: true });
  });
  const paid = paidPlan(folders);
  let code = 0;
  for (const [i, w] of paid.entries()) {
    const saved = join4(output, `${w.label}-results.json`);
    console.log(
      `${tier}: ${values.smoke ? "first case of " : ""}${w.label}, ${w.cells} agent cells.`
    );
    const c = agentIssue([
      "run",
      "--config",
      w.file,
      "--auth",
      tier,
      "--no-progress",
      "--output",
      saved,
      ...w.repeat > 1 ? ["--repeat", String(w.repeat)] : [],
      ...values.smoke ? ["--filter-first-n", "1"] : [],
      "--description",
      `${name} evals: ${tier} ${w.label}${commitNote}`
    ]);
    if (c !== 0 && c !== 100)
      fail(`agent-issue exited ${c} on ${w.label}; the runs after it didn't start.`);
    if (c === 100) code = 100;
    const limited = results(saved).some(
      (r) => r.status === "ERROR" && /rate.?limit|quota|usage limit|too many requests/i.test(r.error ?? "")
    );
    if (limited) {
      const left = paid.slice(i + 1).map((x) => x.label);
      fail(
        `${w.label} hit a usage limit, so the batch stopped there.${left.length ? ` Not started: ${left.join(", ")}.` : ""} Rerun its errors with agent-issue rerun once the limit resets.`
      );
    }
  }
  process.exitCode = code;
}
if (runner === "claude") runClaude(others);
else runAgentIssue(others);
