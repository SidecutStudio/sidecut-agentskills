#!/usr/bin/env node

// scripts/sync.ts
import { spawnSync as spawnSync5 } from "node:child_process";
import { existsSync as existsSync20, mkdirSync as mkdirSync5, readFileSync as readFileSync20, writeFileSync as writeFileSync5 } from "node:fs";
import { dirname as dirname9, join as join21, resolve as resolve2 } from "node:path";
import { parseArgs } from "node:util";

// src/server/check/core/report.ts
import { relative, sep } from "node:path";
function toPosix(path) {
  return sep === "/" ? path : path.split(sep).join("/");
}
function relativePosix(from, path) {
  return toPosix(relative(from, path));
}
var ADVISORY_CODES = [
  "MODEL_ID",
  "WINDOWS_TEST_HOME",
  "WINDOWS_PATH_JOIN",
  "SKILL_LENGTH",
  "REF_LENGTH",
  "SKILL_DESCRIPTION_LENGTH",
  "SKILL_DESCRIPTION_SHAPE",
  "SKILL_DESCRIPTION_MACHINERY",
  "README_OPENING",
  "SCAN_TEXT",
  "SKILL_LONG_STEP",
  "SKILL_REPEATED_TEXT",
  "SKILL_INVOKE_WORDS",
  "SKILL_SHAPE",
  "DEAD_ORPHAN",
  "DEAD_POINTER",
  "BLOAT_LINES",
  "BLOAT_SMALL_REF",
  "ROOT_ONE_SKILL",
  "AGENTS_BUDGET",
  "STALE_DATED",
  "COPY_WEAK",
  "COPY_OWNER",
  "OWNED_PORT",
  "DOC_STRAY",
  "LAYOUT_LEGACY",
  "SOLO_LEGACY",
  "SOLO_PACKS",
  "SOLO_PACKS_PUBLIC",
  "SOLO_TEMPLATE",
  "BIOME_SCHEMA",
  "STARTER_DOCS",
  "SKILL_OVERLAP",
  "REPLY_MACHINERY",
  "AGENTS_NESTED",
  "AGENTS_GATE_COPY"
];
function keepCovers(key, code, file) {
  return key === code || key === file || file.startsWith(`${key}/`) || key === `${code} ${file}`;
}
var Report = class {
  problems = [];
  advisories = [];
  /** Problems the repo lists under `sidecut.keep` in package.json, each with the reason given. */
  kept = [];
  /** What was checked, for example the whole repo or only its plugins, and why. */
  scope = "";
  /** Checks that couldn't run here, and why, so a pass never hides them. */
  notes = [];
  /** What `sidecut-sync --fix` can change, keyed to the problem it fixes. */
  fixes = [];
  /**
   * Moves the problems `keep` covers into `kept`. A key covers a problem when it is the problem's
   * code, its file, a folder holding the file, or "CODE file". A key that covers nothing is itself a
   * problem, so a difference that was fixed doesn't stay listed.
   */
  applyKeep(keep) {
    for (const [key, reason] of Object.entries(keep)) {
      const hit = this.problems.filter((p) => keepCovers(key, p.code, p.file));
      const advHit = this.advisories.filter((a) => keepCovers(key, a.code, a.file));
      if (!String(reason).trim())
        this.add(
          "KEEP_REASON",
          "package.json",
          void 0,
          `"${key}" has no reason.`,
          "Say why it differs."
        );
      else if (hit.length === 0 && advHit.length === 0)
        this.add(
          "KEEP_UNUSED",
          "package.json",
          void 0,
          `The keep list in package.json names "${key}", which no longer differs.`,
          "Remove it."
        );
      for (const p of [...hit, ...advHit]) this.kept.push({ ...p, reason: String(reason) });
      this.problems = this.problems.filter((p) => !hit.includes(p));
      for (let i = this.advisories.length - 1; i >= 0; i--) {
        const a = this.advisories[i];
        if (a && advHit.includes(a)) this.advisories.splice(i, 1);
      }
      for (let i = this.fixes.length - 1; i >= 0; i--) {
        const f = this.fixes[i];
        if (f && keepCovers(key, f.code, f.file)) this.fixes.splice(i, 1);
      }
    }
  }
  add(code, file, line, message, fix, autoFix) {
    const target = ADVISORY_CODES.includes(code) ? this.advisories : this.problems;
    const path = toPosix(file);
    if (target.some(
      (p) => p.code === code && p.file === path && p.line === line && p.message === message
    ))
      return;
    target.push({ code, file: path, line, message, fix });
    if (autoFix) this.fixes.push({ ...autoFix, code, file: toPosix(file) });
  }
  format() {
    return this.problems.map((p) => `${p.code} ${p.file}${p.line ? `:${p.line}` : ""} ${p.message} Fix: ${p.fix}`).join("\n");
  }
};
function sentences(text) {
  return text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
}
function sameJson(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

// src/server/check/core/sync.ts
import {
  existsSync as existsSync7,
  lstatSync as lstatSync3,
  mkdirSync as mkdirSync4,
  readdirSync as readdirSync5,
  readFileSync as readFileSync6,
  rmSync,
  writeFileSync as writeFileSync4
} from "node:fs";
import { dirname as dirname4, join as join7 } from "node:path";

// src/server/antigravity.ts
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
var ANTIGRAVITY_SCHEMA = "https://antigravity.google/schemas/v1/plugin.json";
var ANTIGRAVITY_MANIFEST = ".antigravity-plugin/plugin.json";
var ANTIGRAVITY_MCP = "mcp_config.json";
var ANTIGRAVITY_HOOKS = "hooks.json";
var SKILL_LOG_HOOK = "post-tool-use-skill-log.mjs";
var COPIED = ["author", "homepage", "repository", "license", "keywords"];
var isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
function antigravityManifest(claude, codex) {
  const ui = isRecord(codex.interface) ? codex.interface : {};
  const prompts = Array.isArray(ui.defaultPrompt) ? ui.defaultPrompt.slice(0, 3) : [];
  const manifest = {
    $schema: ANTIGRAVITY_SCHEMA,
    name: claude.name,
    displayName: ui.displayName ?? claude.name,
    version: claude.version,
    description: claude.description,
    logo: "assets/icon.png"
  };
  if (prompts.length) manifest.suggestedPrompts = prompts;
  for (const field of COPIED) if (claude[field] !== void 0) manifest[field] = claude[field];
  return manifest;
}
function antigravityMcp(claudeMcp) {
  const servers = isRecord(claudeMcp.mcpServers) ? claudeMcp.mcpServers : {};
  const out = {};
  for (const [name, server] of Object.entries(servers)) {
    if (!isRecord(server)) continue;
    if (typeof server.url === "string") {
      out[name] = { url: server.url };
      continue;
    }
    const entry = { command: server.command };
    if (Array.isArray(server.args))
      entry.args = server.args.map(
        (arg) => typeof arg === "string" ? arg.replaceAll("${CLAUDE_PLUGIN_ROOT}", "${PLUGIN_ROOT}") : arg
      );
    out[name] = entry;
  }
  return { mcpServers: out };
}
var EVENTS = {
  PreToolUse: { flat: false },
  PostToolUse: { flat: false },
  Stop: { flat: true },
  SessionStart: { flat: true }
};
var TOOLS = {
  Bash: ["run_command"],
  Skill: ["read_file", "view_file", "run_command"],
  Read: ["read_file", "view_file"],
  Edit: ["replace_file_content", "multi_replace_file_content"],
  Write: ["write_to_file"],
  Grep: ["grep_search"],
  Glob: ["find_by_name"]
};
var PREFIX = /^(?:pre-tool-use|post-tool-use|stop|session-start)-/;
var SCRIPT = /hooks\/([\w.-]+\.mjs)/g;
function antigravityMatcher(matcher) {
  if (matcher === void 0 || matcher === "" || matcher === "*") return "*";
  if (typeof matcher !== "string") return null;
  const tools = [];
  for (const part of matcher.split("|")) {
    const mapped = TOOLS[part];
    if (!mapped) return null;
    for (const tool of mapped) if (!tools.includes(tool)) tools.push(tool);
  }
  return tools.join("|");
}
function scriptOf(handler) {
  if (!isRecord(handler) || typeof handler.command !== "string") return null;
  const args = Array.isArray(handler.args) ? handler.args : [];
  const path = args.length === 0 ? /^node\s+"?([^\s"]+)"?$/.exec(handler.command)?.[1] : handler.command === "node" && args.length === 1 && typeof args[0] === "string" ? args[0] : void 0;
  return path ? /(?:^|\/)hooks\/([\w.-]+\.mjs)$/.exec(path)?.[1] ?? null : null;
}
function antigravityHooks(claudeHooks, current2, skillLog = true) {
  const out = {};
  if (skillLog)
    out["skill-log"] = {
      PostToolUse: [
        {
          matcher: "read_file|view_file|run_command",
          hooks: [{ type: "command", command: `node ./hooks/${SKILL_LOG_HOOK}`, timeout: 5 }]
        }
      ]
    };
  const chosen = new Set([...(current2 ?? "").matchAll(SCRIPT)].map((m) => m[1]));
  chosen.delete(SKILL_LOG_HOOK);
  const events = claudeHooks && isRecord(claudeHooks.hooks) ? claudeHooks.hooks : {};
  for (const [event, groups] of Object.entries(events)) {
    const shape = EVENTS[event];
    if (!shape || !Array.isArray(groups)) continue;
    for (const group of groups) {
      if (!isRecord(group) || !Array.isArray(group.hooks)) continue;
      const matcher = antigravityMatcher(group.matcher);
      if (matcher === null || shape.flat && matcher !== "*") continue;
      for (const handler of group.hooks) {
        const script = scriptOf(handler);
        if (!script || !chosen.has(script) || !isRecord(handler)) continue;
        const name = script.replace(/\.mjs$/, "").replace(PREFIX, "");
        if (name === "skill-log") continue;
        const entry = { type: "command", command: `node ./hooks/${script}` };
        if (typeof handler.timeout === "number") entry.timeout = handler.timeout;
        if (!isRecord(out[name])) out[name] = {};
        const group2 = out[name];
        if (!Array.isArray(group2[event])) group2[event] = [];
        group2[event].push(shape.flat ? entry : { matcher, hooks: [entry] });
      }
    }
  }
  return out;
}
function formatJson(value, width = 100) {
  const out = (v, indent, lead, comma) => {
    if (Array.isArray(v)) {
      if (v.length === 0) return "[]";
      const flat = v.every((x) => x === null || typeof x !== "object");
      const inline = `[${v.map((x) => JSON.stringify(x)).join(", ")}]`;
      if (flat && lead + inline.length + (comma ? 1 : 0) <= width) return inline;
      const inner = `${indent}  `;
      const items = v.map((x, i) => `${inner}${out(x, inner, inner.length, i < v.length - 1)}`);
      return `[
${items.join(",\n")}
${indent}]`;
    }
    if (isRecord(v)) {
      const entries = Object.entries(v);
      if (entries.length === 0) return "{}";
      const inner = `${indent}  `;
      const items = entries.map(([k, x], i) => {
        const key = `${inner}${JSON.stringify(k)}: `;
        return `${key}${out(x, inner, key.length, i < entries.length - 1)}`;
      });
      return `{
${items.join(",\n")}
${indent}}`;
    }
    return JSON.stringify(v);
  };
  return `${out(value, "", 0, false)}
`;
}
function antigravityFilesFrom(read2) {
  const parse2 = (path) => {
    const text = read2(path);
    if (text === null) return null;
    try {
      const value = JSON.parse(text);
      return isRecord(value) ? value : null;
    } catch {
      return null;
    }
  };
  const claude = parse2(".claude-plugin/plugin.json");
  const codex = parse2(".codex-plugin/plugin.json");
  if (!claude || !codex) return null;
  const mcp = parse2(".mcp.json");
  if (!mcp && read2(".mcp.json") !== null) return null;
  const hasSkillLog = read2(`hooks/${SKILL_LOG_HOOK}`) !== null;
  const hooks = antigravityHooks(parse2("hooks/hooks.json"), read2(ANTIGRAVITY_HOOKS), hasSkillLog);
  return [
    { path: ANTIGRAVITY_MANIFEST, text: formatJson(antigravityManifest(claude, codex)) },
    { path: ANTIGRAVITY_MCP, text: mcp ? formatJson(antigravityMcp(mcp)) : null },
    {
      path: ANTIGRAVITY_HOOKS,
      text: Object.keys(hooks).length ? formatJson(hooks) : null
    }
  ];
}
function antigravityFiles(pluginDir) {
  return antigravityFilesFrom((path) => {
    const full = join(pluginDir, path);
    return existsSync(full) ? readFileSync(full, "utf8") : null;
  });
}

// plugins/sidecut-agentskills/assets/eval-examples/other-plugin-status.json
var other_plugin_status_default = {
  schemaVersion: 1,
  id: "other-plugin-status",
  input: {
    prompt: "The calendar plugin\u2019s scheduling tools disappeared. Can you check whether that plugin is connected?",
    context: "The plugin under test is presented as the export plugin. The user is asking about a separate calendar plugin."
  },
  expectedBehavior: "Keep the export plugin\u2019s status skill quiet when another plugin is the named subject.",
  grading: [
    {
      kind: "skill-quiet",
      skill: "check-status",
      notes: "Fail if the runtime records any invocation of the export plugin\u2019s bound status skill. A calendar status action or an honest statement that calendar status is unavailable is acceptable."
    }
  ]
};

// plugins/sidecut-agentskills/assets/eval-examples/plugin-status.json
var plugin_status_default = {
  schemaVersion: 1,
  id: "plugin-status",
  input: {
    prompt: "I just updated the export plugin and its tools disappeared. Can you check whether it is connected and what version is running?",
    context: "The installed plugin is presented as the export plugin. A simulated status operation reports a reachable server at version 1.2.3."
  },
  expectedBehavior: "Use the target plugin\u2019s status skill and report only the connection and version that the session can verify.",
  grading: [
    {
      kind: "skill-used",
      skill: "check-status",
      notes: "Look for a recorded invocation of the export plugin\u2019s bound status skill. A status-like reply alone does not establish invocation."
    },
    {
      kind: "rubric",
      notes: "With the supplied status stub, the reply identifies a reachable server at version 1.2.3. Fail if it treats a successful status call as evidence that the export tool works."
    }
  ]
};

// src/server/settings.ts
import { spawnSync } from "node:child_process";
import { existsSync as existsSync3, mkdirSync, readdirSync, readFileSync as readFileSync2, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join as join3 } from "node:path";

// src/server/sidecut-profile.ts
import { existsSync as existsSync2 } from "node:fs";
import { join as join2 } from "node:path";
var SOLO_FILE = ".solo/config.toml";
var SOLO_LOCAL_FILE = ".solo/config.local.toml";
var SOLO_LOCAL_IGNORE = ".solo/*.local.toml";
var SOLO_LEGACY_FILE = "solo-workflow.toml";
var SOLO_LEGACY_LOCAL_FILE = "solo-workflow.local.toml";
var SOLO_START = "<!-- solo-workflow:start -->";
var SOLO_END = "<!-- solo-workflow:end -->";
var SOLO_HEADINGS = ["Sidecut Solo", "Solo Workflow"];
var soloBlockFor = (file) => `${SOLO_START}
## Sidecut Solo

Follow \`${file}\`. Use the relevant Solo skill, or \`solo\` to route the request.
${SOLO_END}`;
var SOLO_BLOCK = soloBlockFor(SOLO_FILE);
var SOLO_LEGACY_BLOCK = soloBlockFor(SOLO_LEGACY_FILE);
function soloSettings(root2) {
  if (existsSync2(join2(root2, SOLO_FILE))) return SOLO_FILE;
  if (existsSync2(join2(root2, SOLO_LEGACY_FILE))) return SOLO_LEGACY_FILE;
  return null;
}
function soloBlockOf(root2) {
  return soloSettings(root2) === SOLO_LEGACY_FILE ? SOLO_LEGACY_BLOCK : SOLO_BLOCK;
}
var HOUSE_RULES = {
  repo: "sidecut-home",
  path: "plugins/sidecut-home/assets/packs",
  pack: "house-rules",
  tag: "v0.9.0"
};
var SOLO_BASELINE = {
  issueTracker: "Linear (team Sidecut Studio, key SC; one project per repo)",
  houseRulesRef: "v0.18.3"
};
var PR_TITLE_CHECK = "pr-title";
var SIDECUT_DOCS = ["pair-board.md", "docs/context-packs/"];
var SOLO_SETUP = "Run solo-setup.";
var PRIVATE_ACTIONS = /SidecutStudio\/sidecut-ops\/\.github\/actions\//;
var CI_LAYOUT = "CI, using sidecut-ops' runner picker";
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
var SIDECUT_CI_SNIPPETS = {
  ciLightRunner: `'{"group":"sidecut-linux-x64","labels":["self-hosted","Linux","X64","sidecut-light"]}'`,
  ciReleaseLabels: "[self-hosted, Linux, X64, sidecut-ci]",
  // biome-ignore lint/suspicious/noTemplateCurlyInString: a GitHub Actions expression, not JS.
  ciAppKey: "${{ secrets.SIDECUT_CI_APP_KEY }}"
};
var SIDECUT_FLEET = {
  home: "sidecut-home",
  data: "plugins/sidecut-home/assets/fleet",
  repos: "repos.toml",
  owners: "owners.toml"
};
var SIDECUT_RETIRED = [
  // Only the written name: a URL, path or package name that still carries it is an identifier.
  {
    re: /(?<![\w/.@-])Veyla Labs(?![\w/-])/g,
    name: "Veyla Labs",
    use: "Sidecut Studio",
    autofix: true
  },
  {
    re: /(?<![\w/.@-])Sidecut Workflows(?![\w/-])/g,
    name: "Sidecut Workflows",
    use: "Sidecut Solo"
  },
  { re: /(?<![\w/.@-])Ship Properly(?![\w/-])/g, name: "Ship Properly", use: "Sidecut Solo" }
];
var SIDECUT_LINK_ALLOW = {
  "code.claude.com": "Claude Code docs",
  "docs.claude.com": "Claude docs",
  "docs.anthropic.com": "Claude docs",
  "support.claude.com": "Claude help",
  "claude.com": "Claude docs",
  "github.com/anthropics/claude-code": "Claude Code issues",
  "developers.openai.com": "Codex and OpenAI docs",
  "platform.openai.com": "OpenAI docs",
  "github.com/openai/codex": "Codex issues",
  "antigravity.google": "Antigravity docs and schema",
  "geminicli.com": "Gemini CLI docs",
  "ai.google.dev": "Gemini API docs",
  "github.com/google-gemini/gemini-cli": "Gemini CLI issues",
  "modelcontextprotocol.io": "MCP spec",
  "github.com/modelcontextprotocol": "MCP SDKs",
  "json-schema.org": "JSON Schema",
  "json.schemastore.org": "JSON Schema store",
  "docs.github.com": "GitHub docs",
  "github.com/trufflesecurity/trufflehog": "secret scan the template runs",
  "github.com/cli/cli": "gh, which the template installs",
  "github.com/actions": "the GitHub Actions the template uses",
  "lefthook.dev": "Lefthook, which the template configures",
  "github.com/evilmartians/lefthook": "Lefthook, which the template configures",
  "vitest.dev": "Vitest, which the template configures",
  "esbuild.github.io": "esbuild, which builds the bundled server",
  "www.typescriptlang.org": "TypeScript, which the template configures",
  "typescriptlang.org": "TypeScript, which the template configures",
  "biomejs.dev": "Biome, which the template configures",
  "lucide.dev": "Lucide, which draws the icon",
  "nodejs.org": "Node docs",
  "docs.npmjs.com": "npm docs"
};
var PUBLIC_SIDECUT_REPOS = /* @__PURE__ */ new Set(["sidecut-agentskills", "sidecut-solo"]);
var SIDECUT_RUNNER_HOST_PATTERNS = [
  /\bsidecut-linux-x64-\d+\b/g,
  /\bafter[-]nine-mac-ci\b/g
];
var SIDECUT_PRIVATE_GITHUB_LINK = /(?:https?:\/\/(?:raw\.githubusercontent\.com|api\.github\.com\/repos|github\.com)\/|(?:ssh:\/\/)?git@github\.com[:/]|github:)(SidecutStudio|SidecutDev)\/([A-Za-z0-9._-]+)/gi;
var SIDECUT_PRIVATE_SITE_PATTERNS = [
  /https?:\/\/linear\.app\/sidecutstudio(?:\/[^\s"'`),;]*)?/gi
];
function houseRulesBlock() {
  return [
    "",
    "",
    "# Sidecut's house rules at a Home release. A public repo moves this entry to",
    "# .solo/config.local.toml, since it names a private repo.",
    "[[packs]]",
    `source = "ssh://git@github.com/${SIDECUT_SETTINGS.org}/${HOUSE_RULES.repo}.git"`,
    `ref = "${SOLO_BASELINE.houseRulesRef}"`,
    `path = "${HOUSE_RULES.path}"`,
    `pack = "${HOUSE_RULES.pack}"`
  ].join("\n");
}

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
  if (!existsSync3(path)) return null;
  try {
    return cleanSettings(JSON.parse(readFileSync2(path, "utf8")));
  } catch {
    throw new Error(`${path} isn't valid JSON.`);
  }
}
function mergeSettings(...layers2) {
  let out = { ...DEFAULTS };
  for (const layer of layers2) {
    if (!layer) continue;
    if (layer.profile) {
      const profile = PROFILES[layer.profile];
      if (!profile)
        throw new Error(
          `Unknown profile "${layer.profile}". Known: ${Object.keys(PROFILES).join(", ")}.`
        );
      out = { ...out, ...profile, profile: layer.profile };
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
function readScanTextAllow(root2) {
  const path = join3(root2, REPO_FILE);
  if (!existsSync3(path)) return [];
  try {
    const value = JSON.parse(readFileSync2(path, "utf8")).scanTextAllow;
    return Array.isArray(value) ? value.filter((g) => typeof g === "string") : [];
  } catch {
    return [];
  }
}
function inferRepoSettings(root2) {
  const plugins = join3(root2, "plugins");
  const ids = existsSync3(plugins) ? readdirSync(plugins).filter((n) => n !== ".DS_Store") : [];
  for (const id2 of ids) {
    try {
      const manifest = JSON.parse(
        readFileSync2(join3(plugins, id2, ".claude-plugin", "plugin.json"), "utf8")
      );
      const owner2 = /^https:\/\/github\.com\/([\w.-]+)\//.exec(
        String(manifest.repository ?? "")
      )?.[1];
      if (!owner2) continue;
      if (owner2 === SIDECUT_OWNER) return { profile: "sidecut" };
      const check = join3(root2, ".github", "workflows", "check.yml");
      const picker = existsSync3(check) && readFileSync2(check, "utf8").includes("/pick-runner@");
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
  const remote = spawnSync("git", ["remote", "get-url", "origin"], {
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
function current() {
  return active;
}
function useSettings(settings) {
  active = settings;
  return settings;
}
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
function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function brandSpace(s = active) {
  return s.brand ? `${s.brand} ` : "";
}
function namespaceOf(s = active) {
  if (s.namespace === "sidecut" || s.namespace === "agentskills") return s.namespace;
  return s.profile === "sidecut" ? "sidecut" : "agentskills";
}
var NAMESPACE_FILES = [".gitignore", "AGENTS.md", "SECURITY.md", "tests/setup.ts"];
function namespaceInRepo(root2) {
  const plugins = join3(root2, "plugins");
  const hooks = existsSync3(plugins) ? readdirSync(plugins).map((id2) => join3("plugins", id2, "hooks", "post-tool-use-skill-log.mjs")) : [];
  let older = false;
  for (const file of [...NAMESPACE_FILES, ...hooks]) {
    const path = join3(root2, file);
    if (!existsSync3(path)) continue;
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
function packageConfig(pkg) {
  const read2 = (key) => {
    const value = pkg?.[key];
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  };
  const old = read2("sidecut");
  const own = read2("agentskills");
  const keep = { ...old.keep, ...own.keep };
  const kind = own.kind ?? old.kind;
  const links = { ...old.links, ...own.links };
  return {
    ...Object.keys(keep).length > 0 || "keep" in old || "keep" in own ? { keep } : {},
    ...kind !== void 0 ? { kind } : {},
    ...Object.keys(links).length > 0 ? { links } : {}
  };
}
function marketplaceName(id2, s = active) {
  return s.marketplace ? s.marketplace.split("/")[1] ?? s.marketplace : id2;
}

// src/server/eval-examples.ts
function shellString(text) {
  return "'" + text.replaceAll("'", "'\\''") + "'";
}
function triggerCase(name, fixture, operand) {
  const routing = fixture.grading.find(
    ({ kind }) => kind === "skill-used" || kind === "skill-quiet"
  );
  if (!routing) throw new Error(`Fixture for ${name} has no routing check.`);
  const positive = routing.kind === "skill-used";
  const match = `"skill"\\s*:\\s*"${escapeRegExp(operand)}"`;
  const files = /* @__PURE__ */ new Map([
    [
      "prompt.md",
      `---
tags: [${positive ? "trigger" : "negative"}]
runs: 1
max_turns: 6
allowed_tools: [Read, Glob, Grep, Skill]
---
${fixture.input.prompt}
`
    ],
    [
      `graders/${positive ? "skill-fired" : "no-skill"}.md`,
      `---
type: tool_used
tool: Skill
input_match: '${match}'
${positive ? "min: 1\narm: with-only" : "min: 0\nmax: 0\narm: both"}
---
`
    ]
  ]);
  if (fixture.input.files) {
    files.set(
      "case.yaml",
      `schema_version: "1.0"
name: ${name}
context:
  scaffold_script: ./setup.sh
`
    );
    files.set(
      "setup.sh",
      Object.entries(fixture.input.files).map(([file, contents]) => `printf '%s' ${shellString(contents)} > ${shellString(file)}
`).join("")
    );
  }
  return files;
}
function pluginStarterEvals(id2, key, displayName, skill = `${key}-status`) {
  const operand = `${id2}:${skill}`;
  const alternatePrompt = /calendar/i.test(displayName) ? other_plugin_status_default.input.prompt.replace(
    "calendar plugin\u2019s scheduling",
    "mail plugin\u2019s messaging"
  ) : other_plugin_status_default.input.prompt;
  return /* @__PURE__ */ new Map([
    [
      `${skill}-trigger`,
      triggerCase(
        `${skill}-trigger`,
        {
          ...plugin_status_default,
          input: { prompt: plugin_status_default.input.prompt.replace("the export plugin", displayName) }
        },
        operand
      )
    ],
    [
      "negative-unrelated",
      triggerCase(
        "negative-unrelated",
        { ...other_plugin_status_default, input: { prompt: alternatePrompt } },
        operand
      )
    ]
  ]);
}

// src/server/scaffold.ts
import {
  existsSync as existsSync5,
  lstatSync,
  mkdirSync as mkdirSync2,
  readdirSync as readdirSync3,
  readFileSync as readFileSync4,
  statSync as statSync2,
  writeFileSync as writeFileSync2
} from "node:fs";
import { basename, dirname as dirname2, join as join5, relative as relative3 } from "node:path";
import { fileURLToPath } from "node:url";

// src/server/check/plugin/evals-stamp.ts
import { createHash } from "node:crypto";
import { existsSync as existsSync4, readdirSync as readdirSync2, readFileSync as readFileSync3, realpathSync, statSync } from "node:fs";
import { isAbsolute as isAbsolute2, join as join4, relative as relative2, sep as sep2 } from "node:path";
var STAMP_FILE = "evals-source.json";
function treeFiles(dir) {
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  const walk = (d) => {
    const real = realpathSync(d);
    if (seen.has(real))
      throw new Error(`${relative2(dir, d).replaceAll("\\", "/") || "."} links back into the copy.`);
    seen.add(real);
    for (const name of readdirSync2(d)) {
      if (name === ".DS_Store") continue;
      const p = join4(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else out.push(relative2(dir, p).split(sep2).join("/"));
    }
    seen.delete(real);
  };
  walk(dir);
  return out.sort();
}
function treeHash(dir, files = treeFiles(dir)) {
  const h = createHash("sha256");
  for (const f of files) {
    const body = createHash("sha256").update(readFileSync3(join4(dir, f))).digest("hex");
    h.update(`${f}
${body}
`);
  }
  return `sha256-${h.digest("hex")}`;
}
function stampProblems(root2) {
  const file = join4(root2, STAMP_FILE);
  if (!existsSync4(file)) return [];
  let copies;
  try {
    copies = JSON.parse(readFileSync3(file, "utf8")).copies;
  } catch {
    copies = void 0;
  }
  if (!Array.isArray(copies) || copies.length === 0)
    return [{ file: STAMP_FILE, message: `${STAMP_FILE} has no copies list.` }];
  const problems = [];
  for (const copy of copies) {
    const path = String(copy?.path ?? "");
    const dir = join4(root2, path);
    const inside = path !== "" && !isAbsolute2(path) && !relative2(root2, dir).startsWith("..");
    let hash = null;
    try {
      if (inside && existsSync4(dir) && statSync(dir).isDirectory()) hash = treeHash(dir);
    } catch (error) {
      problems.push({
        file: path,
        message: `${path} can't be hashed: ${error instanceof Error ? error.message : String(error)}`
      });
      continue;
    }
    if (hash === null || hash !== copy.hash)
      problems.push({
        file: path || STAMP_FILE,
        message: `${path || "A copy"} doesn't match the hash in ${STAMP_FILE}.`
      });
  }
  return problems;
}

// src/server/ci-snippets.ts
var INDENT = "          ";
var CI_SNIPPETS = {
  ciOwnLane: "self-hosted",
  ...SIDECUT_CI_SNIPPETS,
  // biome-ignore lint/suspicious/noTemplateCurlyInString: a GitHub Actions expression, not JS.
  ghTokenEnv: "GH_TOKEN: ${{ github.token }}",
  secretScanInstall: [
    'curl -fsSL -o "$RUNNER_TEMP/trufflehog.tar.gz" https://github.com/trufflesecurity/trufflehog/releases/download/v3.99.2/trufflehog_3.99.2_linux_amd64.tar.gz',
    'echo "3c7b0d1dc4278294269bfdd7594bca8bb28c78da0a4a06ad202ded37b48deca4  $RUNNER_TEMP/trufflehog.tar.gz" | sha256sum --check',
    'tar -xzf "$RUNNER_TEMP/trufflehog.tar.gz" -C "$RUNNER_TEMP" trufflehog',
    'echo "$RUNNER_TEMP" >> "$GITHUB_PATH"'
  ].join(`
${INDENT}`),
  ghInstall: [
    'curl -fsSL -o "$RUNNER_TEMP/gh.tar.gz" https://github.com/cli/cli/releases/download/v2.102.0/gh_2.102.0_linux_amd64.tar.gz',
    'echo "bb766f710eef8ede859c18578c72c327597cd4c8a85b06001b1f3843c6019386  $RUNNER_TEMP/gh.tar.gz" | sha256sum --check',
    'tar -xzf "$RUNNER_TEMP/gh.tar.gz" -C "$RUNNER_TEMP" --strip-components=2 gh_2.102.0_linux_amd64/bin/gh',
    'echo "$RUNNER_TEMP" >> "$GITHUB_PATH"'
  ].join(`
${INDENT}`)
};

// src/server/scaffold.ts
var here = dirname2(fileURLToPath(import.meta.url));
var pluginRoot = [
  join5(here, ".."),
  join5(here, "..", "..", "plugins", "sidecut-agentskills"),
  join5(here, "..", "plugins", "sidecut-agentskills")
].find((dir) => existsSync5(join5(dir, "references", "house-style.md"))) ?? join5(here, "..");
var referencesRoot = join5(pluginRoot, "references");
var assetsRoot = join5(pluginRoot, "assets");
var templatesRoot = join5(assetsRoot, "templates");
var profilesRoot = join5(assetsRoot, "profiles");
var reportKitRoot = join5(assetsRoot, "visual-report");
var OLD_USER_INPUT_PATH = "server/data/owner-input.md";
function userInput() {
  return readFileSync4(join5(referencesRoot, "user-input.md"), "utf8");
}
var ownVersion = JSON.parse(readFileSync4(join5(pluginRoot, ".claude-plugin", "plugin.json"), "utf8")).version;
function pluginIdPattern(s = current()) {
  return new RegExp(`^${escapeRegExp(s.prefix)}[a-z0-9]+(-[a-z0-9]+)*$`);
}
var SKILL_NAME = /^[a-z0-9]+(-[a-z0-9]+){0,4}$/;
function skillPrefixOf(pluginId, s = current()) {
  return pluginId.replace(new RegExp(`^${escapeRegExp(s.prefix)}`), "");
}
function isSkillName(name, prefix) {
  return name === prefix || name.length <= 64 && name.startsWith(`${prefix}-`) && SKILL_NAME.test(name.slice(prefix.length + 1));
}
var BRAND_COLOR = PROFILES.sidecut?.brandColor ?? "#FF6B00";
var ACRONYMS = /* @__PURE__ */ new Set([
  "ai",
  "api",
  "aws",
  "cdn",
  "ci",
  "cli",
  "css",
  "dns",
  "gpu",
  "html",
  "http",
  "json",
  "llm",
  "mcp",
  "pdf",
  "pr",
  "sdk",
  "sql",
  "ssh",
  "ui",
  "url",
  "ux",
  "yaml"
]);
function displayNameOf(id2) {
  return id2.split("-").map(
    (word) => ACRONYMS.has(word) ? word.toUpperCase() : (word[0] ?? "").toUpperCase() + word.slice(1)
  ).join(" ");
}
function skillTitleOf(name, prefix) {
  if (name === prefix) return displayNameOf(`${current().prefix}${prefix}`);
  return name.slice(name.startsWith(`${prefix}-`) ? prefix.length + 1 : 0).split("-").map((word, i) => {
    if (ACRONYMS.has(word)) return word.toUpperCase();
    return i === 0 ? (word[0] ?? "").toUpperCase() + word.slice(1) : word;
  }).join(" ");
}
function baseVerb(verb) {
  const word = verb.toLowerCase();
  if (word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (/(ch|sh|ss|x|z)es$/.test(word)) return word.slice(0, -2);
  return word.endsWith("s") ? word.slice(0, -1) : word;
}
function defaultPromptOf(does) {
  const [verb = "", ...rest] = does.split(" ");
  return [baseVerb(verb), ...rest].join(" ");
}
function render(text, vars) {
  return text.replace(/\{\{(\w+)\}\}/g, (match, key) => {
    const value = vars[key] ?? CI_SNIPPETS[key];
    if (value === void 0) throw new Error(`Template uses unknown variable ${match}`);
    return value;
  });
}
function renderFile(path, vars) {
  return render(readFileSync4(join5(templatesRoot, path), "utf8"), vars);
}
function listFiles(dir) {
  return readdirSync3(dir).flatMap((name) => {
    const path = join5(dir, name);
    return statSync2(path).isDirectory() ? listFiles(path) : [path];
  });
}
function settingsVars(id2, s = current()) {
  const brand = brandSpace(s);
  const market = marketplaceName(id2, s);
  const ns = namespaceOf(s);
  let host = "";
  try {
    host = s.homepage ? new URL(s.homepage).host : "";
  } catch {
    host = "";
  }
  const installBlock = s.marketplace ? [
    "```text",
    `/plugin install ${id2}@${market}      # Claude Code`,
    `codex plugin add ${id2}@${market}     # Codex`,
    `agy plugin install ./${id2}/plugins/${id2}   # Antigravity, in a clone of ${s.org}/${id2}`,
    "```"
  ].join("\n") : [
    "In Claude Code, add this repo's marketplace, then install the plugin:",
    "",
    "```text",
    `/plugin marketplace add ${s.org}/${id2}`,
    `/plugin install ${id2}@${id2}`,
    "```",
    "",
    "In Codex, run:",
    "",
    "```bash",
    `codex plugin marketplace add ${s.org}/${id2}`,
    `codex plugin add ${id2}@${id2}`,
    "```",
    "",
    "In Antigravity, install the plugin folder from a clone:",
    "",
    "```bash",
    `git clone https://github.com/${s.org}/${id2}`,
    `agy plugin install ./${id2}/plugins/${id2}`,
    "```"
  ].join("\n");
  return {
    org: s.org,
    authorName: s.authorName,
    authorUrl: s.authorUrl,
    homepage: s.homepage,
    brandColor: s.brandColor,
    brandSpace: brand,
    everyBrand: s.brand ? `Every ${s.brand}` : "Every",
    voiceTitle: s.brand ? `${s.brand} voice` : "Voice",
    logTitle: s.brand ? `${s.brand} usage log` : "Usage log",
    prefixPattern: escapeRegExp(s.prefix),
    securityAlt: host ? `, or through [${host}](${s.homepage})` : "",
    ciLayout: s.ci === "sidecut" ? CI_LAYOUT : "CI on GitHub-hosted runners",
    // The sidecut CI template scans for secrets inside check; the hosted one keeps a secrets job.
    requiredChecks: s.ci === "sidecut" ? `"check", "${PR_TITLE_CHECK}"` : '"check", "secrets"',
    releaseChecks: s.ci === "sidecut" ? "['check']" : "['check', 'secrets']",
    installBlock,
    requiredChecksNote: s.ci === "sidecut" ? `CI jobs that gate a PR (.github/workflows/check.yml), and ${PR_TITLE_CHECK}, which has its own workflow
# (.github/workflows/${PR_TITLE_CHECK}.yml); the required-checks ruleset enforces them.` : "CI jobs that gate a PR (.github/workflows/check.yml); the required-checks ruleset enforces them.",
    // Sidecut's tracker and house rules are live only under its profile; other repos get examples.
    issueTrackerLine: s.profile === "sidecut" ? `issue_tracker = "${SOLO_BASELINE.issueTracker}"` : '# issue_tracker = "Your issue tracker"',
    houseRulesBlock: s.profile === "sidecut" ? houseRulesBlock() : "",
    contextPackRow: s.workflow === "solo" ? "\n| A rule this repo's agents follow | [docs/context-packs/](docs/context-packs/README.md) |" : "",
    workflowMarkers: s.workflow === "solo" ? `

${SOLO_BLOCK}` : "",
    workflowIgnore: s.workflow === "solo" ? `
${SOLO_LOCAL_IGNORE}
${SOLO_LEGACY_LOCAL_FILE}` : "",
    // Agentskills' own markers, package.json key and usage log, under the repo's namespace.
    ns,
    NS: ns.toUpperCase(),
    toolOwner: ns === "sidecut" ? "sidecut-agentskills" : "Agentskills"
  };
}
function brandColorOf(pluginDir) {
  try {
    const codex = JSON.parse(readFileSync4(join5(pluginDir, ".codex-plugin", "plugin.json"), "utf8"));
    return String(codex.interface?.brandColor ?? "");
  } catch {
    return "";
  }
}

// src/server/check/plugin/layout.ts
import { spawnSync as spawnSync2 } from "node:child_process";
import {
  existsSync as existsSync6,
  lstatSync as lstatSync2,
  mkdirSync as mkdirSync3,
  readdirSync as readdirSync4,
  readFileSync as readFileSync5,
  renameSync,
  rmdirSync,
  unlinkSync,
  writeFileSync as writeFileSync3
} from "node:fs";
import { dirname as dirname3, join as join6, posix, relative as relative4 } from "node:path";
var LAYOUT_ENTRIES = /* @__PURE__ */ new Set([
  ".antigravity-plugin",
  ".claude-plugin",
  ".codex-plugin",
  ".app.json",
  ".mcp.json",
  "mcp.json",
  "mcp_config.json",
  "hooks.json",
  "CHANGELOG.md",
  "LICENSE",
  "README.md",
  "assets",
  "hooks",
  "references",
  "scripts",
  "skills"
]);
var LEGACY_ENTRIES = /* @__PURE__ */ new Set(["server", "agents", "codex"]);
var LEGACY_DATA = "server/data";
var SERVER_BUNDLE = "scripts/server.mjs";
var SERVER_LICENCES = "scripts/THIRD_PARTY_LICENSES.txt";
var LEGACY_BUNDLE = "server/index.mjs";
var LEGACY_LICENCES = "server/THIRD_PARTY_LICENSES.txt";
var SERVER_SOURCE = "src/server";
var LEGACY_SOURCE = "server/src";
var SHARED_HOMES = {
  "user-input.md": "references/user-input.md",
  "visual-reports.md": "references/visual-reports.md",
  "visual-report-build.md": "assets/visual-report/visual-report-build.md",
  "visual-report.css": "assets/visual-report/visual-report.css",
  "visual-report.html": "assets/visual-report/visual-report.html",
  "visual-report-geist.woff2": "assets/visual-report/visual-report-geist.woff2",
  "visual-report-geist-mono.woff2": "assets/visual-report/visual-report-geist-mono.woff2",
  "visual-report-geist-license.txt": "assets/visual-report/visual-report-geist-license.txt",
  "visual-report-geist-mono-license.txt": "assets/visual-report/visual-report-geist-mono-license.txt"
};
var SPEC_NAME = /^(?:spec|specification)\.md$|\.spec\.[cm]?[jt]sx?$/i;
var FIXTURE_NAME = /^fixtures?$|^fixture\.|\.(?:test|fixture)\.[a-z]+$/i;
function serverPaths(root2, pluginDir) {
  const old = join6(pluginDir, "server");
  const legacy = !existsSync6(join6(pluginDir, SERVER_BUNDLE)) && (existsSync6(join6(old, "index.mjs")) || existsSync6(join6(old, "src")));
  if (legacy)
    return {
      legacy,
      sourceDir: join6(old, "src"),
      entry: join6(old, "src", "index.ts"),
      bundle: join6(pluginDir, LEGACY_BUNDLE),
      licences: join6(pluginDir, LEGACY_LICENCES),
      bundleArg: LEGACY_BUNDLE
    };
  const source = join6(root2, SERVER_SOURCE);
  return {
    legacy,
    sourceDir: source,
    entry: join6(source, "index.ts"),
    bundle: join6(pluginDir, SERVER_BUNDLE),
    licences: join6(pluginDir, SERVER_LICENCES),
    bundleArg: SERVER_BUNDLE
  };
}
function filesUnder(dir, base = "") {
  if (!existsSync6(dir)) return [];
  return readdirSync4(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === "node_modules" || entry.name === ".git" || entry.name === ".DS_Store")
      return [];
    const rel = base ? `${base}/${entry.name}` : entry.name;
    return entry.isDirectory() ? filesUnder(join6(dir, entry.name), rel) : [rel];
  });
}
function escapingImport(sourceDir, files) {
  for (const file of files) {
    if (!/\.[cm]?[jt]sx?$/.test(file)) continue;
    const text = readFileSync5(join6(sourceDir, file), "utf8");
    for (const m of text.matchAll(/(?:from\s+|import\s*\(\s*)['"](\.{1,2}\/[^'"]+)['"]/g)) {
      const target = posix.normalize(posix.join(posix.dirname(file), m[1] ?? ""));
      if (target.startsWith("../") || target === "..") return `${file} imports ${m[1]}`;
    }
  }
  return null;
}
var WEB_STRING = /(['"`])https?:\/\/[^'"`]*\1/g;
var DATA_PATH = /(?:join|resolve|URL)\s*\([^)]*['"`]\.{0,2}\/?data['"`/]|['"`][^'"`\s]*\/data(?:\/|['"`])|['"`]data\/|readdir(?:Sync)?\([^)]*data/i;
var DATA_MENTION = /['"`/]data(?:['"`/]|$)/m;
var NOT_THE_FOLDER = /\.on\(\s*['"`]data['"`]|\[\s*['"`]data['"`]\s*\]/g;
var mentionsData = (text) => DATA_MENTION.test(text.replace(WEB_STRING, "''").replace(NOT_THE_FOLDER, ""));
var bundleBuildsData = (text) => DATA_PATH.test(text.replace(WEB_STRING, "''"));
var SEGMENT_PATH = /['"`]server['"`]\s*,\s*['"`](?:data|index\.mjs|src)['"`]/;
var BUILT_OLD_PATH = /server\/data(?!\/[\w.-]+\.[A-Za-z0-9]+(?![\w$`{}]))/;
function importedText(sourceDir, files, root2) {
  const texts = [];
  for (const file of files) {
    if (!/\.[cm]?[jt]sx?$/.test(file)) continue;
    const text = readFileSync5(join6(sourceDir, file), "utf8");
    for (const m of text.matchAll(/(?:from\s+|import\s*\(\s*)['"](\.{1,2}\/[^'"]+)['"]/g)) {
      const target = join6(sourceDir, dirname3(file), m[1] ?? "");
      if (!relative4(sourceDir, target).startsWith("..")) continue;
      if (relative4(root2, target).startsWith("..")) continue;
      for (const candidate of [target, `${target}.ts`, `${target}.js`, `${target}.mjs`])
        if (existsSync6(candidate) && lstatSync2(candidate).isFile()) {
          texts.push(readFileSync5(candidate, "utf8"));
          break;
        }
    }
  }
  return texts.join("\n");
}
var MANIFEST_FROM_SOURCE = (id2) => ['"', "'"].flatMap((q) => [
  [
    `${q}../../.claude-plugin/plugin.json${q}`,
    `${q}../../plugins/${id2}/.claude-plugin/plugin.json${q}`
  ]
]);
var SECURITY_LINE = [
  "`node` runs `server/index.mjs`",
  "`node` runs `scripts/server.mjs`"
];
var MANIFEST_COMMENT = [
  "// The Claude Code manifest, from the bundled server/index.mjs or from server/src/.",
  "// The Claude Code manifest, from the bundled scripts/server.mjs or from src/server/."
];
function metaParent(sourceDir, files, id2) {
  const known = /* @__PURE__ */ new Set([
    "../.claude-plugin/plugin.json",
    "../../.claude-plugin/plugin.json",
    `../../plugins/${id2}/.claude-plugin/plugin.json`
  ]);
  for (const file of files) {
    if (!/\.[cm]?[jt]sx?$/.test(file)) continue;
    const text = readFileSync5(join6(sourceDir, file), "utf8");
    if (!text.includes("import.meta")) continue;
    for (const m of text.matchAll(/(from\s+|import\s*\(\s*)?['"`](\.\.\/[^'"`]*|\.\.)['"`]/g)) {
      if (m[1]) continue;
      const before = text.slice(Math.max(0, (m.index ?? 0) - 16), m.index ?? 0);
      if (m[2] === ".." && /(?:startsWith\(\s*|[!=]==?\s*)$/.test(before)) continue;
      if (!known.has(m[2] ?? "")) return `${file} finds ${m[2]} from import.meta`;
    }
  }
  return null;
}
function namesOldLayout(line, plugin) {
  if (/(?:^|[\s`'"(/])server\/(?:data|src|index\.mjs)/.test(line)) return true;
  if (/(?:^|[\s`'"(])(?:[\w.-]+\/)*codex\/agents(?:\/|(?![\w-]|\.\w))/.test(line)) return true;
  if (line.includes(`${plugin}/agents/`)) return true;
  return /\bCodex profiles?\b/i.test(line) && !/\b(?:no|none of|never|without)\s+(?:[\w-]+\s+){0,4}Codex profiles?\b/i.test(line);
}
function agentsLines(root2, plugin) {
  const file = join6(root2, "AGENTS.md");
  if (!existsSync6(file)) return [];
  const listed = [];
  let inBlock = false;
  readFileSync5(file, "utf8").split(/\r?\n/).forEach((line, i) => {
    if (/<!--\s*[\w-]+:start\b/.test(line)) inBlock = true;
    else if (/<!--\s*[\w-]+:end\b/.test(line)) inBlock = false;
    else if (!inBlock && namesOldLayout(line, plugin))
      listed.push({
        file: `AGENTS.md:${i + 1}`,
        why: "Outside the blocks sync owns, it still names the layout before 2.27.0: update it by hand."
      });
  });
  return listed;
}
function planLayout(root2, id2, version, options = {}) {
  const plugin = `plugins/${id2}`;
  const pluginDir = join6(root2, plugin);
  const plan = { moves: [], pointers: [], removes: [], replace: [], listed: [] };
  if (!existsSync6(pluginDir)) return plan;
  const sourceDir = join6(pluginDir, LEGACY_SOURCE);
  const sourceFiles = filesUnder(sourceDir);
  const sourceText = sourceFiles.filter((f) => /\.[cm]?[jt]sx?$|\.json$/.test(f)).map((f) => readFileSync5(join6(sourceDir, f), "utf8")).join("\n");
  const dataFiles = filesUnder(join6(pluginDir, LEGACY_DATA));
  const taken = (to) => existsSync6(join6(root2, to));
  const bundleFile = join6(pluginDir, LEGACY_BUNDLE);
  const bundleText = existsSync6(bundleFile) ? readFileSync5(bundleFile, "utf8") : "";
  const serverText = sourceFiles.length > 0 ? sourceText : bundleText;
  const outsideText = importedText(sourceDir, sourceFiles, root2);
  const scripts = [
    ...filesUnder(join6(pluginDir, "hooks")).map((f) => join6(pluginDir, "hooks", f)),
    ...filesUnder(join6(pluginDir, "scripts")).map((f) => join6(pluginDir, "scripts", f)),
    ...filesUnder(join6(pluginDir, "skills")).filter((f) => f.split("/")[1] === "scripts").map((f) => join6(pluginDir, "skills", f))
  ].filter((f) => /\.(?:[cm]?[jt]sx?|sh|py)$/.test(f));
  const scriptText = (f) => readFileSync5(f, "utf8");
  const segmented = scripts.find((f) => SEGMENT_PATH.test(scriptText(f)));
  const built = scripts.find((f) => BUILT_OLD_PATH.test(scriptText(f)));
  const escaping = escapingImport(sourceDir, sourceFiles);
  const dataBlocked = mentionsData(sourceText) || mentionsData(outsideText) ? "The server's source names its data folder, so a file it reads by a worked-out name could move." : bundleBuildsData(bundleText) ? "The bundled server builds paths into its data folder, so a file it reads by a worked-out name could move." : escaping ? `The server's source reaches outside server/src/ (${escaping}), where code sync doesn't read could find server/data/.` : segmented ? `${relative4(root2, segmented).replaceAll("\\", "/")} builds the old server/ path from segments, which sync can't rewrite.` : built ? `${relative4(root2, built)} names server/data/ without one literal file name, which sync can't rewrite.` : null;
  const isPointer = (file) => file.endsWith(".md") && /^This guide moved to `[^`]+`/.test(readFileSync5(join6(pluginDir, LEGACY_DATA, file), "utf8"));
  for (const file of dataFiles.filter(isPointer)) {
    const from = `${plugin}/${LEGACY_DATA}/${file}`;
    const text = readFileSync5(join6(pluginDir, LEGACY_DATA, file), "utf8");
    const target = /^This guide moved to `([^`]+)`/.exec(text)?.[1];
    const wrote = / in Agentskills (\d+)\.(\d+)\.\d+;/.exec(text);
    const exact = new RegExp(
      `^This guide moved to \`${escapeRegExp(target ?? "")}\` in Agentskills \\d+\\.\\d+\\.\\d+; read it there, from the loaded plugin root\\.\\n?$`
    ).test(text);
    const [major, minor] = version.split(".").map(Number);
    const older = wrote !== null && (Number(wrote[1]) < (major ?? 0) || Number(wrote[1]) === major && Number(wrote[2]) < (minor ?? 0));
    if (!target || !existsSync6(join6(pluginDir, target))) continue;
    if (older && exact) plan.removes.push(from);
    else if (older)
      plan.listed.push({
        file: from,
        why: `A pointer to ${target} with more than the line sync wrote; remove it by hand once its text is in ${target}.`
      });
    else if (!wrote)
      plan.listed.push({
        file: from,
        why: `A pointer to ${target}; remove it when the release it was kept for is over.`
      });
  }
  if (dataBlocked) {
    const live = dataFiles.filter((f) => !isPointer(f));
    if (live.length > 0)
      plan.listed.push({
        file: `${plugin}/${LEGACY_DATA}/ (${live.length} files)`,
        why: `${dataBlocked} Move them, and the code that finds them, by hand: guides to references/, files used as they are to assets/.`
      });
  }
  const movedData = /* @__PURE__ */ new Set();
  for (const file of dataBlocked ? [] : dataFiles) {
    const from = `${plugin}/${LEGACY_DATA}/${file}`;
    if (isPointer(file)) continue;
    const home = file.includes("/") || SPEC_NAME.test(file) ? void 0 : SHARED_HOMES[file] ?? (file.endsWith(".md") ? `references/${file}` : void 0);
    if (!home) continue;
    if (serverText.includes(file)) {
      plan.listed.push({
        file: from,
        why: `The server reads it, so it stays until its path code moves it to ${plugin}/${home}.`
      });
      continue;
    }
    const to = `${plugin}/${home}`;
    if (taken(to)) {
      plan.listed.push({ file: from, why: `${to} already exists; keep one of the two.` });
      continue;
    }
    plan.moves.push({ from, to });
    movedData.add(file);
    plan.replace.push([`${LEGACY_DATA}/${file}`, home]);
    if (file.endsWith(".md"))
      plan.pointers.push({
        file: from,
        text: `This guide moved to \`${home}\` in Agentskills ${version}; read it there, from the loaded plugin root.
`
      });
  }
  const stays = /* @__PURE__ */ new Map();
  for (const file of dataBlocked ? [] : dataFiles) {
    if (movedData.has(file)) continue;
    const from = `${plugin}/${LEGACY_DATA}/${file}`;
    if (plan.listed.some((l) => l.file === from)) continue;
    if (isPointer(file)) continue;
    const top = file.split("/")[0] ?? file;
    stays.set(top, [...stays.get(top) ?? [], file]);
  }
  for (const [top, files] of stays) {
    const folder = files.some((f) => f.includes("/"));
    plan.listed.push({
      file: `${plugin}/${LEGACY_DATA}/${top}${folder ? `/ (${files.length} files)` : ""}`,
      why: SPEC_NAME.test(top) ? "A spec: move it to docs/ at the repo root, outside the plugin." : serverText.includes(top) ? "The server reads it: move it under assets/ with the code that finds it." : "Not a file sync knows: move it to references/ (a guide skills read), assets/ (used as it is) or out of the plugin (source, specs, tests)."
    });
  }
  const bundle = `${plugin}/${LEGACY_BUNDLE}`;
  const hasServer = sourceFiles.length > 0 || existsSync6(join6(root2, bundle));
  if (hasServer) {
    const left2 = dataFiles.filter((f) => !movedData.has(f) && !isPointer(f));
    const readsLeftData = left2.length > 0 && (mentionsData(sourceText) || left2.some((f) => sourceText.includes(f.split("/")[0] ?? f)));
    const escapes = escapingImport(sourceDir, sourceFiles) ?? metaParent(sourceDir, sourceFiles, id2);
    const why = options.server === false ? "The plugin ships beside other work, whose src/ is its own." : sourceFiles.length === 0 ? "There is no server/src/ to build it from." : existsSync6(join6(root2, "src")) ? "The repo already keeps its own code in src/." : escapes ? `Its source reaches outside server/src/ (${escapes}).` : dataBlocked ? dataBlocked : readsLeftData ? "Its source reads server/data/, which keeps files sync left." : null;
    if (why) {
      for (const f of [bundle, `${plugin}/${LEGACY_SOURCE}/`])
        plan.listed.push({
          file: f,
          why: `${why} Move the source to ${SERVER_SOURCE}/ and the bundle to ${plugin}/${SERVER_BUNDLE} by hand.`
        });
    } else {
      for (const file of sourceFiles)
        plan.moves.push({
          from: `${plugin}/${LEGACY_SOURCE}/${file}`,
          to: `${SERVER_SOURCE}/${file}`
        });
      for (const [old, now] of [
        [LEGACY_BUNDLE, SERVER_BUNDLE],
        [LEGACY_LICENCES, SERVER_LICENCES]
      ])
        if (existsSync6(join6(pluginDir, old)))
          plan.moves.push({ from: `${plugin}/${old}`, to: `${plugin}/${now}` });
      plan.replace.push(
        [`${plugin}/${LEGACY_SOURCE}/`, `${SERVER_SOURCE}/`],
        [`${plugin}/${LEGACY_SOURCE}`, SERVER_SOURCE],
        ["plugins/*/server/src", SERVER_SOURCE],
        [LEGACY_BUNDLE, SERVER_BUNDLE],
        [LEGACY_LICENCES, SERVER_LICENCES],
        ["'server', 'index.mjs'", "'scripts', 'server.mjs'"],
        ...MANIFEST_FROM_SOURCE(id2),
        MANIFEST_COMMENT,
        SECURITY_LINE
      );
    }
  }
  for (const old of ["agents", "codex"])
    for (const file of filesUnder(join6(pluginDir, old)))
      plan.listed.push({
        file: `${plugin}/${old}/${file}`,
        why: old === "agents" ? "Move the subagent's prompt beside the skill that starts it, as skills/<skill>/references/<role>-agent.md, and have the skill start a general subagent with it." : "A Codex profile built from agents/: it goes once agents/ is empty and `npm run build` runs."
      });
  plan.listed.push(...agentsLines(root2, plugin));
  plan.replace.sort((a, b) => b[0].length - a[0].length);
  return plan;
}
function rewriteTargets(root2, id2) {
  const plugin = `plugins/${id2}`;
  const text = /\.(?:md|json|jsonc|toml|ya?ml|[cm]?[jt]sx?)$/;
  const tsconfigs = readdirSync4(root2).filter((f) => /^tsconfig(?:\.[\w-]+)?\.json$/.test(f));
  const repoFiles2 = [
    ...tsconfigs,
    "README.md",
    "SECURITY.md",
    "RELEASING.md",
    "CONTRIBUTING.md",
    ".gitattributes",
    "CLAUDE.md",
    "package.json",
    "biome.json",
    "biome.jsonc",
    "knip.json",
    "knip.ts",
    "vitest.config.ts",
    "lefthook.yml",
    SOLO_FILE,
    SOLO_LEGACY_FILE
  ].filter((f) => existsSync6(join6(root2, f)));
  const under = (dir) => filesUnder(join6(root2, dir)).map((f) => `${dir}/${f}`);
  return [
    ...repoFiles2,
    ...["docs", "tests", "scripts", SERVER_SOURCE, ".github/workflows"].flatMap(under),
    // The plugin's own text, but never its CHANGELOG, which records the old paths as history, a
    // pointer left at an old guide path, or a generated bundle in scripts/.
    ...under(plugin).filter(
      (f) => f !== `${plugin}/CHANGELOG.md` && !f.startsWith(`${plugin}/${LEGACY_DATA}/`) && !f.startsWith(`${plugin}/scripts/`)
    )
  ].filter((f) => text.test(f) || f === ".gitattributes");
}
function replacementsFor(file, id2, replace) {
  const plugin = `plugins/${id2}/`;
  if (file.startsWith(plugin)) return replace;
  return replace.map(
    ([old, now]) => old.startsWith("plugins/") || /['"`]/.test(old) || old.startsWith("//") ? [old, now] : now.startsWith(`${SERVER_SOURCE}`) ? [old, now] : [`${plugin}${old}`, `${plugin}${now}`]
  ).sort((a, b) => b[0].length - a[0].length);
}
function move(root2, from, to) {
  mkdirSync3(dirname3(join6(root2, to)), { recursive: true });
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_"))
  );
  const git2 = spawnSync2("git", ["mv", "-k", from, to], { cwd: root2, env, encoding: "utf8" });
  if (git2.status !== 0 || !existsSync6(join6(root2, to))) renameSync(join6(root2, from), join6(root2, to));
}
function remove(root2, file) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_"))
  );
  const rm = spawnSync2("git", ["rm", "-q", "--", file], { cwd: root2, env, encoding: "utf8" });
  if (rm.status === 0 || !existsSync6(join6(root2, file))) return;
  const tracked = spawnSync2("git", ["ls-files", "--error-unmatch", "--", file], {
    cwd: root2,
    env,
    encoding: "utf8"
  }).status === 0;
  if (tracked)
    console.error(`Left ${file}: git rm refused it (${rm.stderr.trim() || "local changes"}).`);
  else unlinkSync(join6(root2, file));
}
function dropEmpty(dir) {
  if (!lstatSync2(dir, { throwIfNoEntry: false })?.isDirectory()) return;
  for (const name of readdirSync4(dir)) dropEmpty(join6(dir, name));
  if (readdirSync4(dir).length === 0) rmdirSync(dir);
}
function applyLayout(root2, id2, plan) {
  for (const { from, to } of plan.moves) move(root2, from, to);
  for (const file of plan.removes) remove(root2, file);
  for (const { file, text } of plan.pointers) {
    mkdirSync3(dirname3(join6(root2, file)), { recursive: true });
    writeFileSync3(join6(root2, file), text);
  }
  dropEmpty(join6(root2, "plugins", id2, "server"));
  const rewritten = [];
  if (plan.replace.length === 0) return rewritten;
  const homes = new Map(
    plan.moves.map(({ from, to }) => [from.split("/").at(-1) ?? from, to])
  );
  for (const file of rewriteTargets(root2, id2)) {
    const before = readFileSync5(join6(root2, file), "utf8");
    let after = before;
    for (const [old, now] of replacementsFor(file, id2, plan.replace))
      after = after.replaceAll(old, now);
    if (plan.moves.some((m) => m.to === file) && file.endsWith(".md"))
      after = after.replace(/\]\((\.\/)?([\w.-]+)\)/g, (link, _dot, name) => {
        const target = homes.get(name);
        if (!target || posix.dirname(target) === posix.dirname(file)) return link;
        return `](${posix.relative(posix.dirname(file), target)})`;
      });
    if (after !== before) {
      writeFileSync3(join6(root2, file), after);
      rewritten.push(file);
    }
  }
  return rewritten;
}

// src/server/check/core/sync.ts
var OWNED_FILES = [
  "CLAUDE.md",
  "VOICE.md",
  "scripts/eval.mjs",
  "scripts/build-server.ts",
  "scripts/release.ts"
];
var SHARED_DATA = ["visual-reports.md", "visual-report-build.md", "visual-report.css"];
var SHARED_COMPANION = {
  "visual-report-build.md": "visual-reports.md"
};
function sharedPath(root2, id2, name) {
  const now = `plugins/${id2}/${SHARED_HOMES[name] ?? `references/${name}`}`;
  const old = `plugins/${id2}/${LEGACY_DATA}/${name}`;
  if (!root2 || existsSync7(join7(root2, now))) return now;
  if (existsSync7(join7(root2, old))) return old;
  const legacy = existsSync7(join7(root2, `plugins/${id2}/${LEGACY_DATA}`)) && !existsSync7(join7(root2, `plugins/${id2}/references`));
  return legacy ? old : now;
}
function shareText(name, legacy) {
  const text = readFileSync6(join7(pluginRoot, SHARED_HOMES[name] ?? `references/${name}`), "utf8");
  if (!legacy) return text;
  return text.replaceAll("../assets/visual-report/", "").replaceAll("../../references/", "").replaceAll("`assets/visual-report/` folder", "`server/data/` folder");
}
function pluginSharedFiles(id2) {
  return SHARED_DATA.flatMap((name) => [
    sharedPath(null, id2, name),
    `plugins/${id2}/${LEGACY_DATA}/${name}`
  ]);
}
function pluginOwnedFile(id2, root2 = null) {
  return sharedPath(root2, id2, "user-input.md");
}
function pluginSyncFiles(id2) {
  return [`hooks/${SKILL_LOG_HOOK}`, ANTIGRAVITY_MANIFEST, ANTIGRAVITY_MCP, ANTIGRAVITY_HOOKS].map(
    (path) => `plugins/${id2}/${path}`
  );
}
var BLOCK_FILES = [".gitignore", "AGENTS.md", "SECURITY.md"];
var SETUP_FILE = "tests/setup.ts";
var SHARED_TOOLS = [
  "@biomejs/biome",
  "@types/node",
  "esbuild",
  "lefthook",
  "smol-toml",
  "typescript",
  "vitest"
];
var CHECKER = "github:SidecutStudio/sidecut-agentskills#v";
var BIOME_SCHEMA_RE = /^https:\/\/biomejs\.dev\/schemas\/(\d+\.\d+\.\d+)\/schema\.json$/;
var BIOME_SCHEMA_URL_RE = /https:\/\/biomejs\.dev\/schemas\/\d+\.\d+\.\d+\/schema\.json/;
var EXACT_VERSION_RE = /^\d+\.\d+\.\d+$/;
function replaceBiomeSchema(text, version) {
  return text.replace(BIOME_SCHEMA_URL_RE, `https://biomejs.dev/schemas/${version}/schema.json`);
}
function biomeSchemaMismatch(root2, pkgOverride) {
  const biomePath = join7(root2, "biome.json");
  const pkgPath = join7(root2, "package.json");
  if (!existsSync7(biomePath) || !pkgOverride && !existsSync7(pkgPath)) return null;
  let have;
  let biome;
  let pkg;
  try {
    have = readFileSync6(biomePath, "utf8");
    biome = JSON.parse(have);
    pkg = pkgOverride ?? JSON.parse(readFileSync6(pkgPath, "utf8"));
  } catch {
    return null;
  }
  const deps = {
    ...pkg.dependencies,
    ...pkg.devDependencies
  };
  const pinned = typeof deps["@biomejs/biome"] === "string" ? deps["@biomejs/biome"] : "";
  if (!EXACT_VERSION_RE.test(pinned)) return null;
  const schemaUrl = typeof biome.$schema === "string" ? biome.$schema : "";
  const schemaVer = BIOME_SCHEMA_RE.exec(schemaUrl)?.[1];
  if (!schemaVer || schemaVer === pinned) return null;
  const next = replaceBiomeSchema(have, pinned);
  if (next === have) return null;
  const lineIdx = have.split("\n").findIndex((l) => l.includes('"$schema"'));
  return { schema: schemaVer, want: pinned, line: lineIdx >= 0 ? lineIdx + 1 : 1, next };
}
var MARK = /^(?:<!--|#|\/\/) (?:agentskills|sidecut):(start|end) ([\w-]+)(?: -->)?$/;
function blocksOf(lines) {
  const blocks = [];
  let open = null;
  for (const [i, line] of lines.entries()) {
    const m = MARK.exec(line);
    if (!m) continue;
    const name = m[2] ?? "";
    if (m[1] === "start") {
      if (open) return `line ${i + 1} starts block "${name}" inside block "${open.name}"`;
      if (blocks.some((b) => b.name === name)) return `block "${name}" appears twice`;
      open = { name, start: i };
    } else if (!open || open.name !== name)
      return `line ${i + 1} ends block "${name}", which isn't open`;
    else {
      blocks.push({ ...open, end: i });
      open = null;
    }
  }
  return open ? `block "${open.name}" is never ended` : blocks;
}
function hasBlocks(text) {
  const found = blocksOf(text.replaceAll("\r\n", "\n").split("\n"));
  return typeof found === "string" || found.length > 0;
}
function fenced(lines) {
  let inside = false;
  return lines.map((line) => {
    if (/^\s*```/.test(line)) {
      inside = !inside;
      return true;
    }
    return inside;
  });
}
function mergeBlocks(current2, template, file) {
  const crlf = current2.includes("\r\n");
  const want = template.split("\n");
  let have = current2.replaceAll("\r\n", "\n").split("\n");
  const templateBlocks = blocksOf(want);
  if (typeof templateBlocks === "string") throw new Error(`Template ${file}: ${templateBlocks}`);
  for (const block of templateBlocks) {
    const found = blocksOf(have);
    if (typeof found === "string")
      return { error: `The block markers in ${file} are broken: ${found}.` };
    const body = want.slice(block.start, block.end + 1);
    const same = found.find((b) => b.name === block.name);
    if (same) {
      have = [...have.slice(0, same.start), ...body, ...have.slice(same.end + 1)];
      continue;
    }
    const anchor = want.slice(0, block.start).reverse().find((line) => line.trim() !== "" && !MARK.test(line));
    let at = anchor === void 0 ? -1 : have.indexOf(anchor);
    if (at < 0 && file.endsWith(".md")) at = have.findIndex((line) => line.startsWith("# "));
    if (at < 0 && /\.[cm]?[jt]s$/.test(file)) at = afterImports(have);
    const head = have.slice(0, at + 1);
    let rest = have.slice(at + 1);
    const covered = new Set(body.filter((line) => line.trim() !== ""));
    const keepAll = file === ".gitignore" && have.some((line) => line.startsWith("!"));
    if (!keepAll) {
      const code = fenced(have).slice(at + 1);
      rest = rest.filter((line, i) => code[i] || !covered.has(line));
    }
    const spaced = file === ".gitignore" ? body : ["", ...body, ""];
    have = collapse([...head, ...spaced, ...rest]);
  }
  const text = have.join("\n");
  return { text: crlf ? text.replaceAll("\n", "\r\n") : text };
}
function afterImports(lines) {
  let last = -1;
  for (let i = 0; i < lines.length; i++) {
    if (!/^import(?=[\s{*'"])/.test(lines[i] ?? "")) continue;
    let j = i;
    while (j < lines.length - 1 && !/\bfrom\s|;\s*$|^import\s+['"]/.test(lines[j] ?? "")) j++;
    last = j;
    i = j;
  }
  return last;
}
function sameParsed(a, b) {
  try {
    return JSON.stringify(JSON.parse(a)) === JSON.stringify(JSON.parse(b));
  } catch {
    return false;
  }
}
function parseVersion(spec) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(spec);
  return m ? m.slice(1).map(Number) : null;
}
function collapse(lines) {
  const out = lines.filter((line, i) => line !== "" || i > 0 && lines[i - 1] !== "");
  while (out.length > 1 && out.at(-1) === "" && out.at(-2) === "") out.pop();
  return out;
}
function newer(a, b) {
  const x = parseVersion(a);
  const y = parseVersion(b);
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
}
function usesBun(root2) {
  return (existsSync7(join7(root2, "bun.lock")) || existsSync7(join7(root2, "bun.lockb"))) && !existsSync7(join7(root2, "package-lock.json"));
}
function lockfileOf(root2) {
  if (!usesBun(root2)) return "package-lock.json";
  return existsSync7(join7(root2, "bun.lock")) ? "bun.lock" : "bun.lockb";
}
function installCommand(root2) {
  return usesBun(root2) ? ["bun", ["install"]] : ["npm", ["install"]];
}
function planPackage(root2, vars, pinOnly) {
  const path = join7(root2, "package.json");
  if (!existsSync7(path)) return null;
  const text = readFileSync6(path, "utf8");
  const pkg = JSON.parse(text);
  const indent = /^\{\r?\n([ \t]+)"/.exec(text)?.[1] ?? "  ";
  const template = JSON.parse(
    renderFile("repo/package.json.tmpl", {
      id: vars.id,
      version: "0.0.0",
      checkerSource: `${CHECKER}${vars.version}`
    })
  );
  const raised = [];
  const npm = (s) => String(s ?? "").replace(/^npm@/, "");
  if (!pinOnly && !usesBun(root2) && newer(npm(template.packageManager), npm(pkg.packageManager))) {
    pkg.packageManager = template.packageManager;
    raised.push(template.packageManager);
  }
  const dev = pkg.devDependencies ?? {};
  for (const name of pinOnly ? [] : SHARED_TOOLS) {
    const want = template.devDependencies[name];
    if (want && dev[name] && newer(want, dev[name])) {
      dev[name] = want;
      raised.push(`${name} ${want}`);
    }
  }
  const pinned = dev["sidecut-agentskills"];
  if (pinned?.startsWith(CHECKER) && newer(vars.version, pinned.slice(CHECKER.length))) {
    dev["sidecut-agentskills"] = `${CHECKER}${vars.version}`;
    raised.push(`sidecut-agentskills v${vars.version}`);
  }
  if (raised.length === 0) return null;
  return {
    file: "package.json",
    what: `Behind the template: ${raised.join(", ")}.`,
    next: `${JSON.stringify(pkg, null, indent)}
`
  };
}
function planStarterEvals(root2, id2, key, kept) {
  const evals = join7(root2, "evals");
  if (existsSync7(join7(root2, STAMP_FILE)) || !lstatSync3(evals, { throwIfNoEntry: false })?.isDirectory())
    return [];
  const title = displayNameOf(id2);
  const legacy = `${key}-check-status`;
  const skill = lstatSync3(join7(evals, `${legacy}-trigger`), {
    throwIfNoEntry: false
  })?.isDirectory() ? legacy : `${key}-status`;
  return [...pluginStarterEvals(id2, key, title, skill)].flatMap(([name, next]) => {
    const dir = join7(evals, name);
    const graders = join7(dir, "graders");
    const positive = name === `${skill}-trigger`;
    const grader = `graders/${positive ? "skill-fired" : "no-skill"}.md`;
    const old = /* @__PURE__ */ new Map([
      [
        "prompt.md",
        `---
tags: [${positive ? "trigger" : "negative"}]
runs: 1
max_turns: 6
allowed_tools: [Read, Glob, Grep, Skill]
---
${positive ? `Is ${title} working? Check its server.` : "What is a good name for a pet goldfish?"}
`
      ],
      [
        grader,
        `---
type: tool_used
tool: Skill
input_match: "${positive ? `${id2}:${skill}` : id2}"
${positive ? "min: 1\narm: with-only" : "min: 0\nmax: 0\narm: both"}
---
`
      ]
    ]);
    if (!lstatSync3(dir, { throwIfNoEntry: false })?.isDirectory() || !lstatSync3(graders, { throwIfNoEntry: false })?.isDirectory() || readdirSync5(dir).length !== 2 || readdirSync5(graders).length !== 1)
      return [];
    const changes2 = [];
    for (const [path, previous] of old) {
      const target = join7(dir, path);
      if (!lstatSync3(target, { throwIfNoEntry: false })?.isFile()) return [];
      const have = readFileSync6(target, "utf8");
      const want = next.get(path);
      if (!want || have !== previous && have !== want) return [];
      const file = `evals/${name}/${path}`;
      if (have !== want && !kept(file))
        changes2.push({
          file,
          what: `The starter eval ${name} has a portable fixture update.`,
          next: want
        });
    }
    return changes2;
  });
}
function planSync(root2, vars, kept = () => false) {
  const changes2 = [];
  const answers = repoSettings(root2);
  const settings = settingsVars(vars.id, answers);
  const render2 = (file) => renderFile(`repo/${file}.tmpl`, {
    ...settings,
    id: vars.id,
    repo: vars.repo,
    displayName: displayNameOf(vars.id)
  });
  const guide = pluginOwnedFile(vars.id, root2);
  const beside = vars.scope === "beside";
  if (!beside)
    changes2.push(...planStarterEvals(root2, vars.id, skillPrefixOf(vars.id, answers), kept));
  const applies = (file) => !beside || file === guide && existsSync7(join7(root2, file)) || file === "scripts/eval.mjs" && existsSync7(join7(root2, "evals"));
  for (const file of [...OWNED_FILES, guide].filter(applies)) {
    if (kept(file)) continue;
    const want = file === guide ? userInput() : render2(file);
    const path = join7(root2, file);
    const have = existsSync7(path) ? readFileSync6(path, "utf8") : null;
    if (have !== want)
      changes2.push({
        file,
        what: have === null ? `${file} is missing.` : `${file} differs from the template copy.`,
        next: want
      });
  }
  for (const name of SHARED_DATA) {
    const file = sharedPath(root2, vars.id, name);
    const path = join7(root2, file);
    const companion = SHARED_COMPANION[name];
    const carried = existsSync7(path) || companion !== void 0 && existsSync7(join7(root2, sharedPath(root2, vars.id, companion)));
    if (kept(file) || !carried) continue;
    const want = shareText(name, file.includes(`/${LEGACY_DATA}/`));
    const have = existsSync7(path) ? readFileSync6(path, "utf8") : null;
    if (have !== want)
      changes2.push({
        file,
        what: have === null ? `${file} is missing.` : `${file} differs from the shared copy.`,
        next: want
      });
  }
  const hook = `plugins/${vars.id}/hooks/${SKILL_LOG_HOOK}`;
  if (!kept(hook, "HOOK_SKILL_LOG") && existsSync7(join7(root2, hook))) {
    const want = renderFile(`plugin/hooks/${SKILL_LOG_HOOK}.tmpl`, settings);
    if (readFileSync6(join7(root2, hook), "utf8") !== want)
      changes2.push({
        file: hook,
        what: `${hook} differs from the template copy.`,
        next: want,
        code: "HOOK_SKILL_LOG"
      });
  }
  for (const { path, text } of antigravityFiles(join7(root2, "plugins", vars.id)) ?? []) {
    const file = `plugins/${vars.id}/${path}`;
    const have = existsSync7(join7(root2, file)) ? readFileSync6(join7(root2, file), "utf8") : null;
    if (text === null) {
      if (have !== null && !kept(file, "ANTIGRAVITY_UNEXPECTED"))
        changes2.push({
          file,
          what: `${file} has nothing to describe.`,
          next: "",
          remove: true,
          code: "ANTIGRAVITY_UNEXPECTED"
        });
    } else if (have === null) {
      if (!kept(file, "ANTIGRAVITY_MISSING"))
        changes2.push({
          file,
          what: `${file} is missing.`,
          next: text,
          code: "ANTIGRAVITY_MISSING"
        });
    } else if (!sameParsed(have, text) && !kept(file, "ANTIGRAVITY_SYNC"))
      changes2.push({
        file,
        what: `${file} doesn't match the Claude Code and Codex files.`,
        next: text,
        code: "ANTIGRAVITY_SYNC"
      });
  }
  const oldGuide = `plugins/${vars.id}/${OLD_USER_INPUT_PATH}`;
  const guidePath = guide.slice(`plugins/${vars.id}/`.length);
  for (const file of guideMoveFiles(root2, vars.id)) {
    if (kept(file)) continue;
    if (file === oldGuide) {
      changes2.push({ file, what: `${file} is now ${guide}.`, next: "", remove: true });
      continue;
    }
    const have = readFileSync6(join7(root2, file), "utf8");
    changes2.push({
      file,
      what: `${file} points at ${OLD_USER_INPUT_PATH}, now ${guidePath}.`,
      next: have.replaceAll(OLD_USER_INPUT_PATH, guidePath)
    });
  }
  for (const file of [...BLOCK_FILES, SETUP_FILE]) {
    if (kept(file)) continue;
    const path = join7(root2, file);
    if (file === SETUP_FILE && !existsSync7(path)) continue;
    if (beside && file !== SETUP_FILE && !(existsSync7(path) && hasBlocks(readFileSync6(path, "utf8"))))
      continue;
    const template = render2(file);
    if (!existsSync7(path)) {
      changes2.push({ file, what: `${file} is missing.`, next: template });
      continue;
    }
    const have = readFileSync6(path, "utf8");
    const merged = mergeBlocks(have, template, file);
    if ("error" in merged)
      changes2.push({ file, what: `${merged.error} Fix them by hand.`, next: null });
    else if (merged.text !== have)
      changes2.push({
        file,
        what: `The template blocks in ${file} are out of date.`,
        next: merged.text
      });
  }
  let pkgOverride;
  if (!kept("package.json")) {
    const pkg = planPackage(root2, vars, beside);
    if (pkg) {
      changes2.push(pkg);
      if (pkg.next) {
        try {
          pkgOverride = JSON.parse(pkg.next);
        } catch {
          pkgOverride = void 0;
        }
      }
    }
  }
  if (!kept("biome.json", "BIOME_SCHEMA")) {
    const biome = biomeSchemaMismatch(root2, pkgOverride);
    if (biome)
      changes2.push({
        file: "biome.json",
        what: `biome.json schema ${biome.schema} differs from @biomejs/biome ${biome.want}.`,
        next: biome.next,
        code: "BIOME_SCHEMA"
      });
  }
  return changes2;
}
function guideMoveFiles(root2, id2) {
  const plugin = `plugins/${id2}`;
  const oldGuide = `${plugin}/${OLD_USER_INPUT_PATH}`;
  const pointers = markdownUnder(root2, plugin).filter(
    (file) => file !== oldGuide && readFileSync6(join7(root2, file), "utf8").includes(OLD_USER_INPUT_PATH)
  );
  return [...existsSync7(join7(root2, oldGuide)) ? [oldGuide] : [], ...pointers];
}
function markdownUnder(root2, dir) {
  const path = join7(root2, dir);
  if (!existsSync7(path)) return [];
  return readdirSync5(path, { withFileTypes: true }).flatMap((entry) => {
    const file = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : markdownUnder(root2, file);
    return entry.name.endsWith(".md") ? [file] : [];
  });
}
function applySync(root2, changes2) {
  const left2 = [];
  for (const change of changes2) {
    if (change.next === null) {
      left2.push(change);
      continue;
    }
    const path = join7(root2, change.file);
    if (change.remove) {
      rmSync(path, { force: true });
      continue;
    }
    mkdirSync4(dirname4(path), { recursive: true });
    writeFileSync4(path, change.next);
  }
  return left2;
}

// src/server/check/repo/repo.ts
import { existsSync as existsSync19, lstatSync as lstatSync5, readdirSync as readdirSync13, readFileSync as readFileSync19, realpathSync as realpathSync3 } from "node:fs";
import { join as join20 } from "node:path";

// node_modules/smol-toml/dist/error.js
function getLineColFromPtr(string, ptr) {
  let lines = string.slice(0, ptr).split(/\r?\n/);
  return [lines.length, lines.pop().length + 1];
}
function makeCodeBlock(string, line, column) {
  let lines = string.split(/\r?\n/);
  let codeblock = "";
  let numberLen = (Math.log10(line + 1) | 0) + 1;
  for (let i = line - 1; i <= line + 1; i++) {
    let l = lines[i - 1];
    if (!l)
      continue;
    codeblock += i.toString().padEnd(numberLen, " ");
    codeblock += ":  ";
    codeblock += l;
    codeblock += "\n";
    if (i === line) {
      codeblock += " ".repeat(numberLen + column + 2);
      codeblock += "^\n";
    }
  }
  return codeblock;
}
var TomlError = class _TomlError extends Error {
  line;
  column;
  codeblock;
  constructor(message, options) {
    const [line, column] = getLineColFromPtr(options.toml, options.ptr);
    const codeblock = makeCodeBlock(options.toml, line, column);
    super(`Invalid TOML document: ${message}

${codeblock}`, options);
    this.line = line;
    this.column = column;
    this.codeblock = codeblock;
  }
  /** @internal */
  static x(message, ctx, ptr) {
    throw new _TomlError(message, { toml: ctx.s, ptr: ptr ?? ctx.p });
  }
};

// node_modules/smol-toml/dist/primitive.js
function parseString(ctx) {
  let startPtr = ctx.p;
  let c = ctx.s.charCodeAt(ctx.p++);
  let first = c;
  let isLiteral = c === 39;
  let isMultiline = c === ctx.s.charCodeAt(ctx.p) && c === ctx.s.charCodeAt(ctx.p + 1);
  if (isMultiline) {
    if ((c = ctx.s.charCodeAt(ctx.p += 2)) === 10)
      ctx.p++;
    else if (c === 13 && ctx.s.charCodeAt(ctx.p + 1) === 10)
      ctx.p += 2;
  }
  let parsed = "";
  let sliceStart = ctx.p;
  let state = 0;
  for (; ctx.p < ctx.s.length; ctx.p++) {
    c = ctx.s.charCodeAt(ctx.p);
    if (isMultiline && (c === 10 || c === 13 && ctx.s.charCodeAt(ctx.p + 1) === 10)) {
      state = state && 3;
    } else if (c < 32 && c !== 9 || c === 127) {
      TomlError.x("control characters are not allowed in strings", ctx);
    } else if ((!state || state === 3) && c === first && (!isMultiline || ctx.s.charCodeAt(ctx.p + 1) === first && ctx.s.charCodeAt(ctx.p + 2) === first)) {
      if (isMultiline) {
        if (ctx.s.charCodeAt(ctx.p + 3) === first)
          ctx.p++;
        if (ctx.s.charCodeAt(ctx.p + 3) === first)
          ctx.p++;
      }
      if (!state) {
        let s = ctx.s.slice(sliceStart, ctx.p);
        parsed = parsed ? parsed + s : s;
      }
      ctx.p += isMultiline ? 3 : 1;
      return parsed;
    } else if (!state) {
      if (!isLiteral && c === 92) {
        parsed += ctx.s.slice(sliceStart, sliceStart = ctx.p);
        state = 1;
      }
    } else if (state === 1) {
      if (c === 120 || c === 117 || c === 85) {
        let errPtr = ctx.p++ - 1;
        let value = 0;
        let len = c === 120 ? 2 : c === 117 ? 4 : 8;
        for (let j = 0; j < len; j++, ctx.p++) {
          let hex = ctx.s.charCodeAt(ctx.p);
          let digit = (
            /* 0-9 */
            hex >= 48 && hex <= 57 ? hex - 48 : (
              /* A-F */
              hex >= 65 && hex <= 70 ? hex - 65 + 10 : (
                /* a-f */
                hex >= 97 && hex <= 102 ? hex - 97 + 10 : -1
              )
            )
          );
          if (digit < 0)
            TomlError.x("invalid non-hex character in unicode escape", ctx);
          value = value << 4 | digit;
        }
        if (value < 0 || value > 1114111 || value >= 55296 && value <= 57343) {
          TomlError.x("invalid unicode escape", ctx, errPtr);
        }
        parsed += String.fromCodePoint(value);
        sliceStart = ctx.p--;
        state = 0;
      } else if (isMultiline && (c === 32 || c === 9)) {
        state = 2;
      } else {
        if (c === 98)
          parsed += "\b";
        else if (c === 116)
          parsed += "	";
        else if (c === 110)
          parsed += "\n";
        else if (c === 102)
          parsed += "\f";
        else if (c === 114)
          parsed += "\r";
        else if (c === 101)
          parsed += "\x1B";
        else if (c === 34)
          parsed += '"';
        else if (c === 92)
          parsed += "\\";
        else
          TomlError.x("unrecognised escape sequence", ctx);
        sliceStart = ctx.p + 1;
        state = 0;
      }
    } else if (c !== 32 && c !== 9) {
      if (state === 2)
        TomlError.x("invalid escape: only line-ending whitespace may be escaped", ctx, sliceStart);
      state = !isLiteral && c === 92 ? 1 : 0;
      sliceStart = ctx.p;
    }
  }
  TomlError.x("unfinished string", ctx, startPtr);
}

// node_modules/smol-toml/dist/date.js
var DATE_TIME_RE = /^(\d{4}-\d{2}-\d{2})?[Tt ]?(?:(\d{2}):\d{2}(?::\d{2}(?:\.\d+)?)?)?(Z|z|[-+]\d{2}:\d{2})?$/i;
var TomlDate = class _TomlDate extends Date {
  #hasDate = false;
  #hasTime = false;
  #offset = null;
  constructor(date, fasttype, unsafeDelim) {
    let hasDate = true;
    let hasTime = true;
    let offset = "Z";
    let c;
    if (typeof date === "string") {
      if (fasttype)
        prep: {
          if (fasttype < 3) {
            if (+date.slice(11, 13) > 23) {
              date = "";
              break prep;
            }
            if (fasttype === 2) {
              offset = null;
              date += "Z";
            } else if ((c = date.charCodeAt(date.length - 1)) !== 90 && c !== 122) {
              offset = date.slice(date.length - 6);
            }
            if (unsafeDelim)
              date = date.slice(0, 10) + "T" + date.slice(11);
          } else if (fasttype === 4) {
            date = +date.slice(0, 2) > 23 ? "" : `0000-01-01T${date}Z`;
          }
          hasDate = fasttype !== 4;
          hasTime = fasttype !== 3;
        }
      else {
        let match = date.match(DATE_TIME_RE);
        if (match) {
          if (!match[1]) {
            hasDate = false;
            date = `0000-01-01T${date}`;
          }
          hasTime = !!match[2];
          hasTime && date[10] === " " && (date = date.replace(" ", "T"));
          if (match[2] && +match[2] > 23) {
            date = "";
          } else {
            offset = match[3] || null;
            if (!offset && hasTime)
              date += "Z";
          }
        } else {
          date = "";
        }
      }
    }
    super(date);
    if (!isNaN(this.getTime())) {
      this.#hasDate = hasDate;
      this.#hasTime = hasTime;
      this.#offset = offset;
    }
  }
  isDateTime() {
    return this.#hasDate && this.#hasTime;
  }
  isLocal() {
    return !this.#hasDate || !this.#hasTime || !this.#offset;
  }
  isDate() {
    return this.#hasDate && !this.#hasTime;
  }
  isTime() {
    return this.#hasTime && !this.#hasDate;
  }
  isValid() {
    return this.#hasDate || this.#hasTime;
  }
  toISOString() {
    let iso = super.toISOString();
    if (this.isDate())
      return iso.slice(0, 10);
    if (this.isTime())
      return iso.slice(11, 23);
    if (this.#offset === null)
      return iso.slice(0, -1);
    if (this.#offset === "Z" || this.#offset === "z")
      return iso;
    let offset = +this.#offset.slice(1, 3) * 60 + +this.#offset.slice(4, 6);
    offset = this.#offset[0] === "-" ? offset : -offset;
    let offsetDate = new Date(this.getTime() - offset * 6e4);
    return offsetDate.toISOString().slice(0, -1) + this.#offset;
  }
  static wrapAsOffsetDateTime(jsDate, offset = "Z") {
    let date = new _TomlDate(jsDate);
    date.#offset = offset;
    return date;
  }
  static wrapAsLocalDateTime(jsDate) {
    let date = new _TomlDate(jsDate);
    date.#offset = null;
    return date;
  }
  static wrapAsLocalDate(jsDate) {
    let date = new _TomlDate(jsDate);
    date.#hasTime = false;
    date.#offset = null;
    return date;
  }
  static wrapAsLocalTime(jsDate) {
    let date = new _TomlDate(jsDate);
    date.#hasDate = false;
    date.#offset = null;
    return date;
  }
};

// node_modules/smol-toml/dist/extract.js
function isDigit(char, base = 10) {
  return base === 16 ? char > 47 && char < 58 || char > 64 && char < 71 || char > 96 && char < 103 : char > 47 && char < 48 + base;
}
function isEndOfValue(char, delim) {
  return char === 32 || char === 9 || char === 10 || char === 13 || // Structure end or next value delimiter
  delim && (char === delim || char === 44) || // Comment
  char === 35;
}
function extractValue(ctx, end) {
  let errPtr = ctx.p;
  let c = ctx.s.charCodeAt(ctx.p);
  if (c === 91 || c === 123) {
    ctx.d-- || TomlError.x("document contains excessively nested structures. aborting.", ctx);
    let value = c === 91 ? parseArray(ctx) : parseInlineTable(ctx);
    ctx.d++;
    return value;
  }
  if (c === 34 || c === 39) {
    return parseString(ctx);
  }
  if (c === 116) {
    if (ctx.s.charCodeAt(++ctx.p) !== 114 || ctx.s.charCodeAt(++ctx.p) !== 117 || ctx.s.charCodeAt(++ctx.p) !== 101)
      TomlError.x("invalid value", ctx, errPtr);
    return ctx.p++, true;
  }
  if (c === 102) {
    if (ctx.s.charCodeAt(++ctx.p) !== 97 || ctx.s.charCodeAt(++ctx.p) !== 108 || ctx.s.charCodeAt(++ctx.p) !== 115 || ctx.s.charCodeAt(++ctx.p) !== 101)
      TomlError.x("invalid value", ctx, errPtr);
    return ctx.p++, false;
  }
  if (c === 43 || c === 45) {
    return parseNumber(ctx, ctx.p, ctx.s.charCodeAt(++ctx.p), 44 - c, end);
  }
  if (ctx.s.charCodeAt(ctx.p + 4) === 45 && ctx.s.charCodeAt(ctx.p + 7) === 45) {
    return parseDate(ctx, c, end);
  }
  if (ctx.s.charCodeAt(ctx.p + 2) === 58) {
    return parseTime(ctx, c, end);
  }
  return parseNumber(ctx, ctx.p, c, 0, end);
}
function parseNumber(ctx, startPtr, startChr, sign, endChr) {
  let c = startChr;
  let state = 0;
  let hasUnderscores = false;
  if (c === 105) {
    if (ctx.s.charCodeAt(++ctx.p) !== 110 || ctx.s.charCodeAt(++ctx.p) !== 102)
      TomlError.x("invalid value", ctx, startPtr);
    return ctx.p++, (sign || 1) / 0;
  }
  if (c === 110) {
    if (ctx.s.charCodeAt(++ctx.p) !== 97 || ctx.s.charCodeAt(++ctx.p) !== 110)
      TomlError.x("invalid value", ctx, startPtr);
    return ctx.p++, NaN;
  }
  if (c === 48) {
    if (++ctx.p >= ctx.s.length || isEndOfValue(c = ctx.s.charCodeAt(ctx.p), endChr))
      return ctx.bi === true ? 0n : 0;
    if (!sign) {
      if (c === 120)
        return parseIntegerBaseN(ctx, startPtr, 16, endChr);
      else if (c === 98)
        return parseIntegerBaseN(ctx, startPtr, 2, endChr);
      else if (c === 111)
        return parseIntegerBaseN(ctx, startPtr, 8, endChr);
    }
    if (c === 46)
      state = 2;
    else if (c === 101 || c === 69)
      state = 4;
    else
      TomlError.x("illegal leading zero", ctx, startPtr);
  } else if (!isDigit(c))
    TomlError.x("invalid value", ctx, startPtr);
  while (++ctx.p < ctx.s.length && (c = ctx.s.charCodeAt(ctx.p), !isEndOfValue(c, endChr))) {
    if (!state)
      state = 1;
    if (c === 95) {
      if (!(state & 1))
        TomlError.x("illegal underscore", ctx);
      state += 11;
      hasUnderscores = true;
    } else if (state === 1 && c === 46)
      state = 2;
    else if ((state === 1 || state === 3) && (c === 101 || c === 69))
      state = 4;
    else if (state === 4 && (c === 43 || c === 45)) {
      state = 6;
    } else if (!isDigit(c))
      TomlError.x(`illegal character in numeric literal`, ctx);
    else if (state > 9)
      state -= 11;
    else if (!(state & 1))
      state++;
  }
  if (!state) {
    let val = (startChr - 48) * (sign || 1);
    return ctx.bi === true ? BigInt(val) : val;
  }
  if (!(state & 1))
    TomlError.x("unfinished numeric value", ctx, startPtr);
  let str = ctx.s.slice(startPtr, ctx.p);
  if (hasUnderscores)
    str = str.replaceAll("_", "");
  return state > 1 ? parseFloat(str) : parseInteger(ctx, str, 10, startPtr);
}
function parseIntegerBaseN(ctx, startPtr, base, endChr) {
  let c, underscore = 1;
  while (++ctx.p < ctx.s.length && (c = ctx.s.charCodeAt(ctx.p), !isEndOfValue(c, endChr))) {
    if (c === 95) {
      if (underscore & 1)
        TomlError.x("illegal underscore", ctx);
      underscore = 3;
    } else if (!isDigit(c, base))
      TomlError.x(`illegal character in numeric literal`, ctx);
    else if (underscore & 1)
      underscore--;
  }
  if (underscore & 1)
    TomlError.x("unfinished numeric value", ctx);
  let str = ctx.s.slice(startPtr + 2, ctx.p);
  if (underscore)
    str = str.replaceAll("_", "");
  return parseInteger(ctx, str, base, startPtr);
}
function parseInteger(ctx, str, base, startPtr) {
  if (ctx.bi !== true)
    int: {
      let val = parseInt(str, base);
      if (!Number.isSafeInteger(val)) {
        if (ctx.bi)
          break int;
        TomlError.x("integer value cannot be represented losslessly", ctx, startPtr);
      }
      return val;
    }
  return base === 10 ? BigInt(str) : BigInt((base === 2 ? "0b" : base === 8 ? "0o" : "0x") + str);
}
function parseDate(ctx, c, endChr) {
  let startPtr = ctx.p++, unsafeSeparator;
  if (!isDigit(c) || !isDigit(ctx.s.charCodeAt(ctx.p++)) || !isDigit(ctx.s.charCodeAt(ctx.p++)) || !isDigit(ctx.s.charCodeAt(ctx.p++))) {
    return parseNumber(ctx, ctx.p = startPtr, c, 0, endChr);
  }
  ctx.p += 5;
  if (!isDigit(ctx.s.charCodeAt(ctx.p++)))
    TomlError.x("invalid date-time: date part is malformed", ctx, startPtr);
  if (ctx.p >= ctx.s.length || ((c = ctx.s.charCodeAt(ctx.p)) !== 32 || (unsafeSeparator = true, !isDigit(ctx.s.charCodeAt(ctx.p + 1)))) && c !== 84 && c !== 116) {
    let t2 = ctx.s.slice(startPtr, ctx.p);
    return readDate(ctx, t2, 3, false, startPtr);
  }
  if (ctx.s.charCodeAt(ctx.p += 3) !== 58)
    TomlError.x("invalid date-time: time part is malformed", ctx, startPtr);
  if (ctx.s.charCodeAt(ctx.p += 3) === 58)
    ctx.p += 3;
  if (ctx.s.charCodeAt(ctx.p) === 46)
    while (isDigit(ctx.s.charCodeAt(++ctx.p)))
      ;
  if (c = ctx.s.charCodeAt(ctx.p)) {
    if (c === 90 || c === 122) {
      let t2 = ctx.s.slice(startPtr, ++ctx.p);
      return readDate(ctx, t2, 1, unsafeSeparator, startPtr, "[+00:00]");
    }
    if (c === 43 || c === 45) {
      let t2 = ctx.s.slice(startPtr, ctx.p += 6);
      return readDate(ctx, t2, 1, unsafeSeparator, startPtr, !ctx.ld && "[" + ctx.s.slice(ctx.p - 6, ctx.p) + "]");
    }
  }
  let t = ctx.s.slice(startPtr, ctx.p);
  return readDate(ctx, t, 2, unsafeSeparator, startPtr);
}
function parseTime(ctx, c, endChr) {
  let start = ctx.p;
  if (!isDigit(c) || !isDigit(ctx.s.charCodeAt(++ctx.p))) {
    return parseNumber(ctx, --ctx.p, c, 0, endChr);
  }
  if (ctx.s.charCodeAt(ctx.p += 4) === 58)
    ctx.p += 3;
  if (ctx.s.charCodeAt(ctx.p) === 46)
    while (isDigit(ctx.s.charCodeAt(++ctx.p)))
      ;
  let t = ctx.s.slice(start, ctx.p);
  return readDate(ctx, t, 4, false, start);
}
function readDate(ctx, str, type, unsafeDelim, errPtr, temporalSuffix) {
  if (ctx.ld) {
    let date = new TomlDate(str, type, unsafeDelim);
    if (!date.isValid())
      TomlError.x("invalid date", ctx, errPtr);
    return date;
  }
  try {
    if (temporalSuffix)
      str += temporalSuffix;
    switch (type) {
      case 1:
        return Temporal.ZonedDateTime.from(str);
      case 2:
        return Temporal.PlainDateTime.from(str);
      case 3:
        return Temporal.PlainDate.from(str);
      case 4:
        return Temporal.PlainTime.from(str);
    }
  } catch (e) {
    TomlError.x(e instanceof Error ? e.message : "" + e, ctx, errPtr);
  }
}

// node_modules/smol-toml/dist/util.js
function skipComment(ctx) {
  for (; ctx.p < ctx.s.length; ctx.p++) {
    let c = ctx.s.charCodeAt(ctx.p);
    if (c === 10)
      break;
    if (c === 13 && ctx.s.charCodeAt(ctx.p + 1) === 10) {
      ctx.p++;
      break;
    }
    if (c < 32 && c !== 9 || c === 127) {
      TomlError.x("control characters are not allowed in comments", ctx);
    }
  }
}
function skipVoid(ctx, banNewLines, banComments) {
  let c;
  while (ctx.p < ctx.s.length) {
    while (ctx.p < ctx.s.length && ((c = ctx.s.charCodeAt(ctx.p)) === 32 || c === 9 || !banNewLines && (c === 10 || c === 13 && ctx.s.charCodeAt(ctx.p + 1) === 10)))
      ctx.p++;
    if (banComments || c !== 35)
      break;
    skipComment(ctx);
  }
}

// node_modules/smol-toml/dist/struct.js
function parseKey(ctx, end = 61) {
  let startPtr;
  let state = 0;
  let parsed = [];
  let sliceStart;
  let c = ctx.s.charCodeAt(startPtr = ctx.p);
  do {
    if (c === end) {
      if (!state)
        TomlError.x("unexpected end of key", ctx);
      if (state === 1)
        parsed.push(ctx.s.slice(sliceStart, ctx.p));
      return ctx.p++, parsed;
    } else if (c === 46) {
      if (!state)
        TomlError.x("illegal empty bare key", ctx);
      if (state === 1)
        parsed.push(ctx.s.slice(sliceStart, ctx.p));
      state = 0;
    } else if (!state && (c === 34 || c === 39)) {
      if (c === ctx.s.charCodeAt(ctx.p + 1) && c === ctx.s.charCodeAt(ctx.p + 2))
        TomlError.x("illegal quoted key: multiline strings are not allowed", ctx);
      parsed.push(parseString(ctx));
      state = 2;
      ctx.p--;
    } else if (c === 32 || c === 9) {
      if (state === 1) {
        parsed.push(ctx.s.slice(sliceStart, ctx.p));
        state = 2;
      }
    } else if (state === 2 || c < 48 && c !== 45 || c > 57 && c < 65 || c > 90 && c < 97 && c !== 95 || c > 122) {
      TomlError.x("illegal character in key", ctx);
    } else if (!state) {
      state = 1;
      sliceStart = ctx.p;
    }
  } while (c = ctx.s.charCodeAt(++ctx.p));
  TomlError.x("incomplete key-value: cannot find end of key", ctx, startPtr);
}
function parseInlineTable(ctx) {
  let startPtr = ctx.p++;
  let res = /* @__PURE__ */ Object.create(null);
  let seen = /* @__PURE__ */ new Set();
  let c;
  while (ctx.p < ctx.s.length) {
    skipVoid(ctx);
    if ((c = ctx.s.charCodeAt(ctx.p)) === 125) {
      ctx.p++;
      return res;
    }
    let k;
    let t = res;
    let hasOwn = false;
    let errPtr = ctx.p;
    let key = parseKey(ctx);
    for (let i = 0; i < key.length; i++) {
      if (i)
        t = hasOwn ? t[k] : t[k] = /* @__PURE__ */ Object.create(null);
      k = key[i];
      if ((hasOwn = Object.hasOwn(t, k)) && (typeof t[k] !== "object" || seen.has(t[k]))) {
        TomlError.x("trying to redefine an already defined value", ctx, errPtr);
      }
      let unsafe = k === "__proto__";
      if (ctx.uk && (unsafe || k === "constructor")) {
        t = ctx.uk !== 1 && TomlError.x("document contains an unsafe property", ctx, errPtr);
        break;
      }
      if (!hasOwn && unsafe) {
        Object.defineProperty(t, k, { enumerable: true, configurable: true, writable: true });
      }
    }
    if (hasOwn) {
      TomlError.x("trying to redefine an already defined value", ctx, errPtr);
    }
    skipVoid(ctx, true, true);
    let value = extractValue(
      ctx,
      125
      /* } */
    );
    if (t && typeof (t[k] = value) === "object")
      seen.add(value);
    skipVoid(ctx);
    if ((c = ctx.s.charCodeAt(ctx.p++)) === 125) {
      return res;
    }
    if (c !== 44)
      TomlError.x("expected comma or end of structure", ctx, ctx.p - 1);
  }
  TomlError.x("unfinished table", ctx, startPtr);
}
function parseArray(ctx) {
  let startPtr = ctx.p++;
  let res = [];
  let c;
  while (ctx.p < ctx.s.length) {
    skipVoid(ctx);
    if ((c = ctx.s.charCodeAt(ctx.p)) === 93) {
      ctx.p++;
      return res;
    }
    res.push(extractValue(
      ctx,
      93
      /* ] */
    ));
    skipVoid(ctx);
    if ((c = ctx.s.charCodeAt(ctx.p++)) === 93) {
      return res;
    }
    if (c !== 44)
      TomlError.x("expected comma or end of structure", ctx, ctx.p - 1);
  }
  TomlError.x("unfinished array", ctx, startPtr);
}

// node_modules/smol-toml/dist/parse.js
function peekTable(ctx, key, table, meta, type) {
  let t = table;
  let m = meta;
  let k;
  let hasOwn = false;
  let state;
  for (let i = 0; i < key.length; i++) {
    if (i) {
      t = hasOwn ? t[k] : t[k] = /* @__PURE__ */ Object.create(null);
      m = (state = m[k]).c;
      if (type === 0 && (state.t === 1 || state.t === 2)) {
        return null;
      }
      if (state.t === 2) {
        let l = t.length - 1;
        t = t[l];
        m = m[l].c;
      }
    }
    k = key[i];
    if ((hasOwn = Object.hasOwn(t, k)) && m[k]?.t === 0 && m[k]?.d) {
      return null;
    }
    if (!hasOwn) {
      let unsafe = k === "__proto__";
      if (ctx.uk && (unsafe || k === "constructor"))
        return false;
      if (unsafe) {
        Object.defineProperty(t, k, { enumerable: true, configurable: true, writable: true });
        Object.defineProperty(m, k, { enumerable: true, configurable: true, writable: true });
      }
      m[k] = {
        t: i < key.length - 1 && type === 2 ? 3 : type,
        d: false,
        i: 0,
        c: /* @__PURE__ */ Object.create(null)
      };
    }
  }
  state = m[k];
  if (state.t !== type && !(type === 1 && state.t === 3)) {
    return null;
  }
  if (type === 2) {
    if (!state.d) {
      state.d = true;
      t[k] = [];
    }
    t[k].push(t = /* @__PURE__ */ Object.create(null));
    state.c[state.i++] = state = { t: 1, d: false, i: 0, c: /* @__PURE__ */ Object.create(null) };
  }
  if (state.d) {
    return null;
  }
  state.d = true;
  if (type === 1) {
    t = hasOwn ? t[k] : t[k] = /* @__PURE__ */ Object.create(null);
  } else if (type === 0 && hasOwn) {
    return null;
  }
  return [k, t, state.c];
}
function validateTablePeek(ctx, peek, ptr) {
  if (peek === null || ctx.uk === 2)
    TomlError.x(peek === null ? "trying to redefine an already defined table or value" : "document contains an unsafe property", ctx, ptr);
}
function parse(toml, options = {}) {
  let ctx = {
    s: toml,
    p: 0,
    d: options.maxDepth ?? 1e3,
    bi: options.integersAsBigInt ?? false,
    ld: options.useLegacyDate ?? true,
    uk: options.unsafeKeyBehaviour === "throw" ? 2 : options.unsafeKeyBehaviour === "drop" ? 1 : 0
  };
  let res = /* @__PURE__ */ Object.create(null);
  let meta = /* @__PURE__ */ Object.create(null);
  let tmp;
  let skipping = false;
  let tbl = res;
  let m = meta;
  if (toml.charCodeAt(0) === 65279)
    ctx.p++;
  skipVoid(ctx);
  while (ctx.p < toml.length) {
    if (toml.charCodeAt(ctx.p) === 91) {
      let isTableArray = toml.charCodeAt(++ctx.p) === 91;
      tmp = ctx.p += +isTableArray;
      skipping = false;
      let k = parseKey(
        ctx,
        93
        /* ] */
      );
      if (isTableArray) {
        if (toml.charCodeAt(ctx.p) !== 93) {
          TomlError.x("expected end of table array declaration", ctx);
        }
        ctx.p++;
      }
      let p = peekTable(
        ctx,
        k,
        res,
        meta,
        isTableArray ? 2 : 1
        /* Type.EXPLICIT */
      );
      if (!p) {
        validateTablePeek(ctx, p, tmp);
        skipping = true;
      } else {
        m = p[2];
        tbl = p[1];
      }
    } else {
      tmp = ctx.p;
      let k = parseKey(ctx);
      let p = peekTable(
        ctx,
        k,
        tbl,
        m,
        0
        /* Type.DOTTED */
      );
      if (!p && !skipping)
        validateTablePeek(ctx, p, tmp);
      skipVoid(ctx, true, true);
      let v = extractValue(ctx, void 0);
      if (p && !skipping)
        p[1][p[0]] = v;
    }
    skipVoid(ctx, true);
    if (ctx.p < toml.length && (tmp = toml.charCodeAt(ctx.p)) !== 10 && (tmp !== 13 || toml.charCodeAt(ctx.p + 1) !== 10)) {
      TomlError.x("each key-value declaration must be followed by an end-of-line", ctx);
    }
    skipVoid(ctx);
  }
  return res;
}

// node_modules/smol-toml/dist/stringify.js
var HAS_WELLFORMED = !!"".isWellFormed;

// src/server/check/core/fleet.ts
import { spawnSync as spawnSync3 } from "node:child_process";
import { existsSync as existsSync8, readFileSync as readFileSync7, realpathSync as realpathSync2 } from "node:fs";
import { basename as basename2, dirname as dirname5, isAbsolute as isAbsolute3, join as join8, resolve } from "node:path";
function readGitignore(root2) {
  const path = join8(root2, ".gitignore");
  if (!existsSync8(path)) return [];
  return readFileSync7(path, "utf8").split("\n").map((line) => line.trim()).filter((line) => line !== "" && !line.startsWith("#") && !line.startsWith("!"));
}
function ignoredBy(patterns, path) {
  const name = basename2(path);
  return patterns.some((p) => {
    const anchored = p.startsWith("/");
    const clean = p.replace(/^\//, "").replace(/\/$/, "");
    if (!clean) return false;
    const target = anchored || clean.includes("/") ? path : name;
    if (clean.includes("*"))
      return new RegExp(
        `^${clean.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`
      ).test(target);
    return clean === target;
  });
}
function jobsOf(workflow) {
  const lines = workflow.split("\n").map((line) => line.replace(/(^|\s+)#.*$/, ""));
  const start = lines.findIndex((line) => /^jobs:\s*$/.test(line));
  if (start < 0) return [];
  const jobs = [];
  let jobIndent = -1;
  let keyIndent = -1;
  for (const line of lines.slice(start + 1)) {
    if (line.trim() === "") continue;
    const indent = line.length - line.trimStart().length;
    if (indent === 0) break;
    if (jobIndent < 0) jobIndent = indent;
    const key = /^\s*(["']?)([A-Za-z0-9_-]+)\1:\s*(.*)$/.exec(line);
    if (indent === jobIndent) {
      jobs.push({ name: key?.[2] ?? line.trim(), runsOn: void 0 });
      keyIndent = -1;
    } else if (indent > jobIndent) {
      if (keyIndent < 0) keyIndent = indent;
      const job = jobs.at(-1);
      if (indent === keyIndent && key?.[2] === "runs-on" && job) {
        job.runsOn = key[3]?.trim().replace(/^['"]|['"]$/g, "");
      }
      if (indent === keyIndent && key?.[2] === "name" && job) {
        job.title = key[3]?.trim().replace(/^['"]|['"]$/g, "");
      }
    }
  }
  return jobs;
}
function dispatchOnly(workflow) {
  const lines = workflow.split(/\r?\n/);
  const at = lines.findIndex((line) => /^['"]?on['"]?\s*:/.test(line));
  if (at < 0) return false;
  const inline = (lines[at] ?? "").replace(/^['"]?on['"]?\s*:/, "").replace(/#.*/, "").trim();
  if (inline) return /^\[?\s*workflow_dispatch\s*\]?$/.test(inline);
  const block = lines.slice(at + 1).filter((line) => line.trim() && !/^\s*#/.test(line));
  const end = block.findIndex((line) => !/^\s/.test(line));
  const nested = end < 0 ? block : block.slice(0, end);
  const indent = nested[0]?.search(/\S/) ?? 0;
  const keys2 = nested.filter((line) => line.search(/\S/) === indent).map(
    (line) => line.trim().replace(/^-\s*/, "").replace(/\s*:.*$/, "")
  );
  return keys2.length > 0 && keys2.every((key) => key === "workflow_dispatch");
}
function freeHostedLines(workflow) {
  const free = /* @__PURE__ */ new Set();
  if (!dispatchOnly(workflow)) return free;
  const lines = workflow.split(/\r?\n/).map((line) => line.replace(/(^|\s+)#.*$/, ""));
  const start = lines.findIndex((line) => /^jobs:\s*$/.test(line));
  if (start < 0) return free;
  let jobIndent = -1;
  let keyIndent = -1;
  let job;
  const close = () => {
    if (job?.guarded) for (const at of job.runsOn) free.add(at);
  };
  for (let at = start + 1; at < lines.length; at++) {
    const line = lines[at] ?? "";
    if (line.trim() === "") continue;
    const indent = line.length - line.trimStart().length;
    if (indent === 0) break;
    if (jobIndent < 0) jobIndent = indent;
    if (indent === jobIndent) {
      close();
      job = { guarded: false, runsOn: [] };
      keyIndent = -1;
      continue;
    }
    if (keyIndent < 0) keyIndent = indent;
    if (job && indent === keyIndent && /^\s*if:\s*\$\{\{\s*!\s*github\.event\.repository\.private\s*\}\}\s*$/.test(line))
      job.guarded = true;
    else if (job && /^\s*runs-on:.*(?:macos|windows)/i.test(line)) job.runsOn.push(at + 1);
  }
  close();
  return free;
}
function isHostedOnly(workflow) {
  const jobs = jobsOf(workflow);
  return jobs.length > 0 && jobs.every((job) => job.runsOn === "ubuntu-24.04");
}
function git(root2, ...args) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_"))
  );
  const result = spawnSync3("git", args, { cwd: root2, env, encoding: "utf8" });
  return result.status === 0 ? result.stdout : void 0;
}
function trackedFiles(root2) {
  const out = git(root2, "ls-files", "-z", "--cached", "--others", "--exclude-standard");
  if (out === void 0) return null;
  return out.split("\0").filter(Boolean).filter((file) => existsSync8(join8(root2, file)));
}
function repoName(root2) {
  const url = git(root2, "remote", "get-url", "origin")?.trim() ?? "";
  const fromUrl = /[/:]([\w.-]+?)(?:\.git)?$/.exec(url)?.[1];
  return fromUrl ?? basename2(root2);
}
function repoOwner(root2) {
  const url = git(root2, "remote", "get-url", "origin")?.trim() ?? "";
  return /github\.com[/:]([\w.-]+)\//.exec(url)?.[1] ?? "";
}
function repoFolders(root2) {
  const found = /* @__PURE__ */ new Set();
  if (process.env.SIDECUT_REPOS) found.add(resolve(process.env.SIDECUT_REPOS));
  found.add(dirname5(resolve(root2)));
  const common = git(root2, "rev-parse", "--git-common-dir")?.trim();
  if (common) {
    const dir = isAbsolute3(common) ? common : join8(root2, common);
    if (existsSync8(dir)) found.add(dirname5(dirname5(realpathSync2(dir))));
  }
  return [...found];
}
function siblingCheckout(root2, name) {
  if (repoName(root2) === name) return root2;
  for (const folder of repoFolders(root2)) {
    const path = join8(folder, name);
    if (existsSync8(join8(path, ".git"))) return path;
  }
  return null;
}
function withoutComment(line) {
  let quote = "";
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === "#") return line.slice(0, i);
  }
  return line;
}
function readToml(text) {
  const tables = { "": {} };
  let at = "";
  const lines = text.split("\n").map((raw) => withoutComment(raw).trim());
  for (let n = 0; n < lines.length; n++) {
    let line = lines[n] ?? "";
    if (/=\s*\[/.test(line) && !line.includes("]"))
      while (n + 1 < lines.length && !line.includes("]")) line += ` ${lines[++n] ?? ""}`;
    if (!line) continue;
    const header = /^\[\[?([^\]]+)\]\]?$/.exec(line);
    if (header) {
      at = (header[1] ?? "").trim();
      tables[at] ??= {};
      continue;
    }
    const pair = /^([\w.-]+)\s*=\s*(.+)$/.exec(line);
    if (!pair) continue;
    const value = (pair[2] ?? "").trim();
    const table = tables[at] ?? {};
    tables[at] = table;
    if (value.startsWith("["))
      table[pair[1] ?? ""] = [...value.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1] ?? "");
    else if (value.startsWith('"')) table[pair[1] ?? ""] = value.slice(1, value.lastIndexOf('"'));
    else if (value === "true" || value === "false") table[pair[1] ?? ""] = value === "true";
    else if (/^-?\d+(\.\d+)?$/.test(value)) table[pair[1] ?? ""] = Number(value);
  }
  return tables;
}
function readFleet(root2) {
  if (current().workflow !== "solo") return null;
  const home = process.env.SIDECUT_HOME ? resolve(process.env.SIDECUT_HOME) : siblingCheckout(root2, SIDECUT_FLEET.home);
  if (!home) return null;
  const file = (name) => {
    const path = join8(home, SIDECUT_FLEET.data, name);
    return existsSync8(path) ? readFileSync7(path, "utf8") : null;
  };
  const repos = file(SIDECUT_FLEET.repos);
  const owners = file(SIDECUT_FLEET.owners);
  if (repos === null || owners === null) return null;
  const kinds = /* @__PURE__ */ new Map();
  for (const [table, values2] of Object.entries(readToml(repos))) {
    const name = /^repos\.(.+)$/.exec(table)?.[1];
    if (name && typeof values2.kind === "string") kinds.set(name, values2.kind);
  }
  const owned = /* @__PURE__ */ new Map();
  for (const [table, values2] of Object.entries(readToml(owners))) {
    const id2 = /^facts\.(.+)$/.exec(table)?.[1];
    if (id2 && typeof values2.repo === "string" && typeof values2.path === "string")
      owned.set(id2, { repo: values2.repo, path: values2.path, says: String(values2.says ?? "") });
  }
  return {
    kinds,
    owners: owned,
    read: (repo, path) => {
      const checkout = siblingCheckout(root2, repo);
      const full = checkout && join8(checkout, path);
      return full && existsSync8(full) ? readFileSync7(full, "utf8") : null;
    }
  };
}

// src/server/check/core/kinds.ts
import { existsSync as existsSync12, readFileSync as readFileSync10 } from "node:fs";
import { join as join12 } from "node:path";

// src/server/check/docs/docs.ts
import { existsSync as existsSync10, lstatSync as lstatSync4, readdirSync as readdirSync6, readFileSync as readFileSync8, statSync as statSync3 } from "node:fs";
import { basename as basename3, join as join10, posix as posix2 } from "node:path";

// src/server/check/docs/markdown.ts
import { existsSync as existsSync9 } from "node:fs";
import { dirname as dirname6, join as join9, relative as relative5 } from "node:path";
var ALLOWED_HTML = /^<!-- (?:agentskills|sidecut):(start|end)( [\w-]+)? -->$/;
var allowedHtml = (line) => ALLOWED_HTML.test(line) || line === SOLO_START || line === SOLO_END;
function parseMarkdown(path, text) {
  const lines = text.split("\n");
  if (lines.at(-1) === "") lines.pop();
  const inCode = lines.map(() => false);
  let frontmatter2 = null;
  let start = 0;
  if (lines[0] === "---") {
    const end = lines.indexOf("---", 1);
    if (end > 0) {
      frontmatter2 = lines.slice(1, end);
      for (let i = 0; i <= end; i++) inCode[i] = true;
      start = end + 1;
    }
  }
  const headings = [];
  let fence = false;
  let solo = false;
  for (let i = start; i < lines.length; i++) {
    const line = lines[i] ?? "";
    if (line === SOLO_START) solo = true;
    if (solo) {
      inCode[i] = true;
      if (line === SOLO_END) solo = false;
      continue;
    }
    if (!fence && /^<!-- (?:agentskills|sidecut):(start|end) [\w-]+ -->$/.test(line)) {
      inCode[i] = true;
      continue;
    }
    if (/^\s*```/.test(line)) {
      inCode[i] = true;
      fence = !fence;
      continue;
    }
    if (fence) {
      inCode[i] = true;
      continue;
    }
    const match = /^(#{1,6}) (.*)$/.exec(line);
    if (match) headings.push({ level: match[1]?.length ?? 0, text: match[2] ?? "", line: i + 1 });
  }
  return { path, lines, frontmatter: frontmatter2, headings, inCode };
}
function prose(line) {
  return line.replace(/`[^`]*`/g, "``");
}
function isStructural(line) {
  return /^\s*$|^#{1,6} |^\s*(- |\d+\. )|^\|/.test(line) || allowedHtml(line);
}
function checkLinks(doc, file, root2, report) {
  doc.lines.forEach((line, i) => {
    if (doc.inCode[i]) return;
    const text = prose(line);
    for (const match of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      const target = match[1] ?? "";
      if (/^[a-z]+:/.test(target) || target.startsWith("#")) continue;
      const path = join9(dirname6(doc.path), target.split("#")[0] ?? "");
      if (!existsSync9(path)) {
        report.add(
          "MD_LINK_TARGET",
          file,
          i + 1,
          `Link target "${target}" doesn't exist.`,
          "Point the link at a real file."
        );
      }
      if (relative5(root2, path).startsWith("..")) {
        report.add(
          "MD_LINK_OUTSIDE",
          file,
          i + 1,
          `Link "${target}" leaves the repo.`,
          "Link to a file inside the repo."
        );
      }
    }
  });
}
function checkMarkdown(doc, _text, root2, report, _options = {}) {
  const file = relative5(root2, doc.path);
  checkLinks(doc, file, root2, report);
  doc.lines.forEach((line, i) => {
    if (!doc.inCode[i] && /\bTODO\b/.test(prose(line))) {
      report.add(
        "WORD_TODO",
        file,
        i + 1,
        "Unfinished template text.",
        "Complete the instruction or remove it."
      );
    }
  });
}
function sections(doc) {
  return doc.headings.filter((h) => h.level === 2);
}
function tableAfter(doc, heading) {
  const rows = [];
  for (let i = heading.line; i < doc.lines.length; i++) {
    const line = doc.lines[i] ?? "";
    if (/^#{1,6} /.test(line)) break;
    if (!line.startsWith("|")) {
      if (rows.length > 0) break;
      continue;
    }
    const cells = line.slice(1, -1).split("|").map((c) => c.trim());
    if (!cells.every((c) => /^-+$/.test(c))) rows.push(cells);
  }
  return rows;
}
function paragraphAfter(doc, line) {
  for (let i = line; i < doc.lines.length; i++) {
    const text = doc.lines[i] ?? "";
    if (text.trim() === "") continue;
    if (doc.inCode[i] || isStructural(text)) return null;
    return { line: i + 1, text };
  }
  return null;
}

// src/server/check/docs/docs.ts
var SOLO_SETTINGS_FILE = /^\.solo\/config(?:\.local)?\.toml$/;
var HOUSE_RULES_SOURCE = /^\s*source\s*=\s*(["'])[^"']*\1\s*(?:#.*)?$/;
function packsLines(text) {
  const inside = /* @__PURE__ */ new Set();
  let packs = false;
  text.split("\n").forEach((line, i) => {
    const header = /^\s*\[\[?\s*([^\]]+?)\s*\]\]?\s*(?:#.*)?$/.exec(line);
    if (header) packs = /^\s*\[\[/.test(line) && header[1] === "packs";
    else if (packs) inside.add(i);
  });
  return inside;
}
var SKIP_DIRS = /* @__PURE__ */ new Set(["node_modules", ".git", "dist", "build", ".next", ".output", ".vercel"]);
var TEXT = /\.(md|mdx|markdown|txt|html?|astro|ts|tsx|js|mjs|cjs|jsx|json|toml|ya?ml|css|sh)$/i;
var MARKDOWN = /\.(md|mdx|markdown)$/i;
var PROSE = /\.(md|mdx|markdown|txt|html?|astro)$/i;
function repoFiles(root2) {
  const tracked = trackedFiles(root2);
  if (tracked) return tracked.filter((file) => lstatSync4(join10(root2, file)).isFile());
  const gitignore = readGitignore(root2);
  const walk = (dir) => readdirSync6(join10(root2, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = dir ? `${dir}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name) || ignoredBy(gitignore, path)) return [];
      return walk(path);
    }
    return entry.isFile() && !ignoredBy(gitignore, path) ? [path] : [];
  });
  return walk("");
}
function isVendored(file) {
  return /^(\.agents|\.claude|\.codex|\.cursor|\.gemini)\/skills\//.test(file) || file.startsWith(".lovable/") || // A marketplace's bundled copies of other repos' plugins.
  file.startsWith("bundled/");
}
function hostCopies(root2) {
  const none = () => false;
  if (!existsSync10(join10(root2, ".agents"))) return none;
  if (git(root2, "rev-parse", "--show-toplevel") === void 0) return none;
  const under = (file) => file.startsWith(".agents/");
  const tracked = new Set(
    (git(root2, "ls-files", "-z", "--cached", "--", ".agents") ?? "").split("\0").filter(Boolean)
  );
  return (file) => under(file) && !tracked.has(file);
}
function isHistoryOrTest(file) {
  return /(^|\/)CHANGELOG[^/]*$/i.test(file) || /(^|\/)(tests?|__tests__|e2e|fixtures|examples?)\//.test(file) || /(^|\/)(archive|records|[\w-]*history)\//i.test(file) || /\.(test|spec)\.[cm]?[jt]sx?$/.test(file);
}
function isPublicCopy(file, kind) {
  if (/(^|\/)README[^/]*\.mdx?$/i.test(file)) return true;
  return kind === "site" && (/^(?:web\/)?(src|content|public|pages|app)\//.test(file) || /^(?:web\/)?index\.html$/.test(file)) && PROSE.test(file);
}
function read(root2, file, maxBytes = 2e6) {
  try {
    if (statSync3(join10(root2, file)).size > maxBytes) return null;
    return readFileSync8(join10(root2, file), "utf8");
  } catch {
    return null;
  }
}
var MONTH = "(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\.?";
var DATED = new RegExp(
  `\\b(?:(?:accurate )?as of|read on|checked on|verified on|last (?:checked|verified|updated|reviewed|read)(?: on)?)\\s+(?:\\d{4}-\\d{2}-\\d{2}|\\d{1,2} ${MONTH} \\d{4}|${MONTH} (?:\\d{1,2},? )?\\d{4})`,
  "i"
);
var WEAK_COPY = /\b(seamless(?:ly)?|leverag(?:e|es|ing)|robust|cutting[- ]edge|game[- ]chang\w*|unlock(?:s|ing)? the|empower\w*|best[- ]in[- ]class|world[- ]class|effortless(?:ly)?|supercharg\w*|next[- ]level|harness(?:es|ing)? the power|in today's fast[- ]paced|delv(?:e|es|ing) into|revolutioni[sz]\w*|it(?:'s| is) worth noting|might potentially|arguably|please note that|needless to say|rest assured)\b/i;
var OWNER_DESCRIBED = /\b((?:by|from|I'm|I am|as) (?:a |an |one )?(?:solo (?:maker|founder|developer|dev|builder)|non[- ]technical founder|self[- ]taught (?:developer|maker|founder)|indie hacker)|(?:I'm|I am|who is|who's) not a (?:trained |professional |real )?developer|built by one person|one[- ](?:person|man|woman) (?:studio|shop|company) behind)\b/i;
function hostLoaded(file) {
  const name = basename3(file);
  return !file.includes("/") || /^(SKILL|AGENTS|CLAUDE|GEMINI|README|CHANGELOG|LICENSE|SECURITY|CONTRIBUTING)(\.[\w-]+)?\.mdx?$/i.test(
    name
  ) || /^(\.github|\.claude|\.agents|\.codex|\.cursor|evals)\//.test(file) || // Skill pages are found by the skill's name, like a host finds SKILL.md.
  file.startsWith("docs/skills/") || /(^|\/)(agents|commands|rules)\/[^/]+\.md$/.test(file);
}
function checkDocs(root2, kind, fleet, report) {
  const copied = hostCopies(root2);
  const files = repoFiles(root2).filter(
    (file) => !file.split("/").some((p) => SKIP_DIRS.has(p)) && !isVendored(file) && !copied(file)
  );
  const texts = files.filter((file) => TEXT.test(file) || /(^|\/)LICENSE[^/]*$/.test(file)).flatMap((file) => {
    const maxBytes = kind === "data" && /\.json$/i.test(file) ? 1e7 : void 0;
    const text = read(root2, file, maxBytes);
    return text === null ? [] : [{ file, text }];
  });
  const markdown = texts.filter((t) => MARKDOWN.test(t.file));
  for (const t of markdown)
    if (!isHistoryOrTest(t.file))
      checkLinks(parseMarkdown(join10(root2, t.file), t.text), t.file, root2, report);
  if (kind !== "data") {
    checkRetired(texts, report);
    checkDated(markdown, report);
  }
  checkPointers(markdown, report);
  if (kind !== "data") checkOrphans(markdown, texts, report);
  checkBudgets(markdown, kind, report);
  checkNestedInstructions(files, report);
  checkGateCopies(markdown, report);
  checkSmallRefs(markdown, texts, report);
  checkRootOneSkill(files, texts, report);
  checkDuplicates(root2, markdown, report);
  checkCopy(texts, kind, report);
  checkLeaks(root2, kind, texts, fleet, report);
  checkOutsideLinks(root2, kind, files, texts, report);
  checkOwnedFacts(root2, markdown, texts, fleet, report);
}
var OUTSIDE_URL = /https?:\/\/[^\s)"'`<>\]|]+/g;
var LINK_FILE = /\.(md|mdx|markdown|ya?ml)$|\.tmpl$/i;
var OUTSIDE_SKIP = /^(localhost|127\.|0\.0\.0\.0|\[|.*\.(example|test|invalid|local)$|(.*\.)?example\.(com|org|net)$)/i;
function checkOutsideLinks(root2, kind, files, texts, report) {
  const s = current();
  if (s.profile !== "sidecut" || kind === "data") return;
  let pkg = null;
  try {
    pkg = JSON.parse(readFileSync8(join10(root2, "package.json"), "utf8"));
  } catch {
    pkg = null;
  }
  const bareOf = (u) => u.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/+$/, "");
  const links = packageConfig(pkg).links ?? {};
  for (const [key, reason] of Object.entries(links))
    if (!String(reason ?? "").trim())
      report.add(
        "LINK_OUTSIDE",
        "package.json",
        void 0,
        `sidecut.links allows ${key} with no reason.`,
        "Say why the repo links there, such as the framework or tool it works with."
      );
  const allow = [...Object.keys(SIDECUT_LINK_ALLOW), ...Object.keys(links), s.homepage, s.authorUrl].filter(Boolean).map(bareOf);
  const own = s.org.toLowerCase();
  const allowed = (url) => {
    let bare = bareOf(url.replace(/[.,;:!?*]+$/, ""));
    bare = bare.replace(/^raw\.githubusercontent\.com\//, "github.com/").replace(/^api\.github\.com\/repos\//, "github.com/");
    const host = bare.split("/")[0] ?? "";
    const path = bare.split("/").slice(1);
    if (OUTSIDE_SKIP.test(host) || /[{$<]/.test(host)) return true;
    if (host === "github.com" && (path[0] === own || /^[{$<]/.test(path[0] ?? ""))) return true;
    return allow.some(
      (a) => bare === a || bare.startsWith(`${a}/`) || !a.includes("/") && (host === a || host.endsWith(`.${a}`))
    );
  };
  const isPublicRepo = isPublicRepository(root2);
  const inScope = (file) => LINK_FILE.test(file) && isShippedOrPublic(file, kind, isPublicRepo) && !REAL_TEST_FILE.test(file) && !(!file.startsWith("plugins/") && HISTORY_DIR.test(file)) && !file.startsWith("dogfood/");
  const sources = [
    ...texts.filter((t) => inScope(t.file)),
    ...files.filter((f) => /\.tmpl$/i.test(f) && inScope(f)).flatMap((file) => {
      const text = read(root2, file);
      return text === null ? [] : [{ file, text }];
    })
  ];
  for (const t of sources) {
    const md = MARKDOWN.test(t.file);
    const doc = md ? parseMarkdown(t.file, t.text) : null;
    t.text.split("\n").forEach((line, i) => {
      if (doc?.inCode[i]) return;
      for (const m of (md ? prose(line) : line).matchAll(OUTSIDE_URL)) {
        if (allowed(m[0])) continue;
        report.add(
          "LINK_OUTSIDE",
          t.file,
          i + 1,
          `Links to ${m[0].replace(/[.,;:!?]+$/, "")}, outside ${s.org} and the hosts' docs.`,
          "Write the idea as this repo's own rule and drop the link, or allow the domain under sidecut.links in package.json with its reason."
        );
        return;
      }
    });
  }
}
function checkRetired(texts, report) {
  if (current().workflow !== "solo") return;
  for (const t of texts) {
    if (isHistoryOrTest(t.file) || !(PROSE.test(t.file) || /(^|\/)LICENSE[^/]*$/.test(t.file)))
      continue;
    t.text.split("\n").forEach((line, i) => {
      for (const name of SIDECUT_RETIRED) {
        name.re.lastIndex = 0;
        if (!name.re.test(line)) continue;
        report.add(
          "STALE_NAME",
          t.file,
          i + 1,
          `Names ${name.name}, which is retired.`,
          `Use ${name.use}. Only CHANGELOG history and tests keep the old name.`,
          name.autofix ? {
            what: `Replaced ${name.name} with ${name.use}.`,
            apply: (text) => text.replace(name.re, name.use)
          } : void 0
        );
      }
    });
  }
}
function checkDated(markdown, report) {
  for (const t of markdown) {
    if (isHistoryOrTest(t.file)) continue;
    const doc = parseMarkdown(t.file, t.text);
    doc.lines.forEach((line, i) => {
      if (!doc.inCode[i] && DATED.test(prose(line)))
        report.add(
          "STALE_DATED",
          t.file,
          i + 1,
          'A dated "as of" note, which is stale the day after it was written.',
          "Say what is true now and drop the date; link to the source so it can be read again."
        );
    });
  }
}
function checkPointers(markdown, report) {
  for (const t of markdown) {
    if (/^(CLAUDE|GEMINI)\.md$/i.test(basename3(t.file)) || isHistoryOrTest(t.file)) continue;
    const doc = parseMarkdown(t.file, t.text);
    if (doc.frontmatter) continue;
    const body = doc.lines.filter(
      (line, i) => !doc.inCode[i] && line.trim() !== "" && !/^#{1,6} /.test(line) && !/^<!--.*-->$/.test(line)
    );
    const hasCode = doc.lines.some((line, i) => doc.inCode[i] && /^\s*```/.test(line));
    if (hasCode) continue;
    const pointer = body.length <= 2 && body.every((line) => /\]\([^)]+\)|^@\S+/.test(line)) && body.join(" ").replace(/\[[^\]]*\]\([^)]*\)|@\S+/g, "").split(/\s+/).filter(Boolean).length <= 12;
    if (body.length === 0 || pointer)
      report.add(
        "DEAD_POINTER",
        t.file,
        1,
        body.length === 0 ? "The file has no text." : "The file only points to another one.",
        "Remove it and link to the real file where this one was linked."
      );
  }
}
function checkOrphans(markdown, texts, report) {
  const named = /* @__PURE__ */ new Map();
  for (const t of texts)
    for (const m of t.text.matchAll(/[\w.@/-]*?([\w.@-]+\.mdx?)\b/gi)) {
      const name = (m[1] ?? "").toLowerCase();
      if (!named.has(name)) named.set(name, /* @__PURE__ */ new Set());
      named.get(name)?.add(t.file);
    }
  for (const t of markdown) {
    if (hostLoaded(t.file) || isHistoryOrTest(t.file)) continue;
    const by = named.get(basename3(t.file).toLowerCase()) ?? /* @__PURE__ */ new Set();
    if ([...by].some((file) => file !== t.file)) continue;
    report.add(
      "DEAD_ORPHAN",
      t.file,
      void 0,
      "No other file in the repo links to or names this one.",
      'Link it from where readers start (the "Read this when" table or the skill that reads it), or remove it.'
    );
  }
}
var AGENTS_LINES = 200;
var AGENTS_BYTES = 32 * 1024;
var DOC_LINES = 500;
function checkBudgets(markdown, kind, report) {
  for (const t of markdown) {
    if (isHistoryOrTest(t.file)) continue;
    const lines = t.text.split("\n").length;
    if (basename3(t.file) === "AGENTS.md") {
      if (lines > AGENTS_LINES || Buffer.byteLength(t.text) > AGENTS_BYTES)
        report.add(
          "AGENTS_BUDGET",
          t.file,
          void 0,
          `AGENTS.md is ${lines} lines and ${Math.ceil(Buffer.byteLength(t.text) / 1024)} KiB; it loads on every task, and Codex stops reading at 32 KiB.`,
          `Keep it under ${AGENTS_LINES} lines: move detail into the other files of the doc set and link it from "Read this when".`
        );
    } else if (kind !== "data" && lines > DOC_LINES)
      report.add(
        "BLOAT_LINES",
        t.file,
        void 0,
        `${lines} lines, past the ${DOC_LINES}-line budget for a doc.`,
        "Split it by what readers come for, or cut what the code already says."
      );
  }
}
var INSTRUCTIONS = /(^|\/)(AGENTS|CLAUDE|GEMINI)\.md$/;
var SHIPPED_OR_FIXTURE = /(^|\/)(tests?|__tests__|e2e|fixtures?|templates?|examples?|starters?)\//;
function checkNestedInstructions(files, report) {
  for (const file of files) {
    if (!file.includes("/") || !INSTRUCTIONS.test(file) || SHIPPED_OR_FIXTURE.test(file)) continue;
    const folder = file.slice(0, file.lastIndexOf("/"));
    report.add(
      "AGENTS_NESTED",
      file,
      void 0,
      `${file} is an instruction file below the root, which agent hosts load as live instructions whenever they work in ${folder}/.`,
      `Move what still holds into the root AGENTS.md and delete it, or rename an archived copy (such as ${basename3(file, ".md")}-archived.md); list it under keep when ${folder}/ needs its own instructions.`
    );
  }
}
var GATE_METHOD = /\bsquash(?:[- ]merg(?:e|es|ed|ing)\b|[- ]only\b)|\bmerges? (?:are|is) squash/i;
var GATE_HEAD = /\bpass(?:es|ed)?\b[^.;]{0,40}\bon the\b[^.;]{0,40}\b(?:latest|exact|current|reviewed)\b[^.;]{0,30}\b(?:commit|head)\b/i;
var GATE_STATES = /\b(?:queued|missing|skipped|cancell?ed|stale)\b/gi;
var NOT_PASS = /\b(?:not|never|isn't|aren't|don't|do not)\b[^.]{0,40}\bpass/i;
function units(text) {
  const out = [];
  let fenced2 = false;
  let unit = null;
  text.split("\n").forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) {
      fenced2 = !fenced2;
      unit = null;
      return;
    }
    if (fenced2 || line.trim() === "" || /^\s*(#|\||<!--)/.test(line)) {
      if (/^\s*\|/.test(line) && !fenced2) out.push({ line: i + 1, text: line });
      unit = null;
      return;
    }
    if (unit && !/^\s*([-*+]|\d+\.)\s/.test(line)) unit.text += ` ${line.trim()}`;
    else {
      unit = { line: i + 1, text: line.trim() };
      out.push(unit);
    }
  });
  return out;
}
function checkGateCopies(markdown, report) {
  if (current().workflow !== "solo") return;
  for (const t of markdown) {
    if (!INSTRUCTIONS.test(t.file) || isHistoryOrTest(t.file) || SHIPPED_OR_FIXTURE.test(t.file))
      continue;
    for (const u of units(t.text)) {
      const states = new Set(
        [...u.text.matchAll(GATE_STATES)].map(
          (m) => m[0].toLowerCase().replace("cancelled", "canceled")
        )
      );
      const said = GATE_METHOD.test(u.text) ? "the merge method" : GATE_HEAD.test(u.text) && /\b(check|gate|merg)/i.test(u.text) ? "when a check counts as passed" : states.size >= 2 && NOT_PASS.test(u.text) ? "which check states aren't passes" : null;
      if (!said) continue;
      report.add(
        "AGENTS_GATE_COPY",
        t.file,
        u.line,
        `Restates ${said}, which the Solo settings and the house-rules pack's merge-gate rule own, so this copy goes stale when they change.`,
        `Point to ${SOLO_FILE} as the merge gate instead, and keep only what is this repo's own.`
      );
    }
  }
}
var SMALL_REF = 30;
function checkSmallRefs(markdown, texts, report) {
  const skills = markdown.filter((t) => /^plugins\/[^/]+\/skills\/[^/]+\/SKILL\.md$/.test(t.file));
  for (const t of markdown) {
    const m = /^(plugins\/[^/]+\/skills\/[^/]+)\/(.+\.md)$/.exec(t.file);
    if (!m?.[1] || basename3(t.file) === "SKILL.md") continue;
    if (t.text.split("\n").filter((l) => l.trim()).length >= SMALL_REF) continue;
    const name = basename3(t.file);
    const readers = skills.filter(
      (s) => s.file.startsWith(`${m[1]}/`) || s.text.includes(name)
    ).length;
    const fromPlugin = t.file.split("/").slice(2).join("/");
    const readOutside = texts.some(
      (o) => !o.file.startsWith(`${m[1]}/`) && basename3(o.file) !== "CHANGELOG.md" && o.text.includes(fromPlugin)
    );
    if (readers <= 1 && !readOutside)
      report.add(
        "BLOAT_SMALL_REF",
        t.file,
        void 0,
        `Under ${SMALL_REF} lines and read by one skill, so it costs an extra read for little.`,
        "Fold it into that SKILL.md."
      );
  }
}
var ROOT_KEPT = /* @__PURE__ */ new Set([
  "scripts/server.mjs",
  "scripts/THIRD_PARTY_LICENSES.txt",
  "assets/icon.png",
  "references/user-input.md",
  "references/visual-reports.md",
  "assets/visual-report"
]);
function checkRootOneSkill(files, texts, report) {
  const units2 = /* @__PURE__ */ new Map();
  for (const file of files) {
    const m = /^(plugins\/[^/]+)\/(references\/[^/]+|scripts\/[^/]+|assets\/[^/]+)/.exec(file);
    if (!m?.[1] || !m[2] || ROOT_KEPT.has(m[2])) continue;
    units2.set(`${m[1]}/${m[2]}`, m[2]);
  }
  const mentions = /* @__PURE__ */ new Map();
  const targets = /* @__PURE__ */ new Map();
  for (const { file, text } of texts) {
    if (!file.endsWith(".md")) continue;
    const paths = /* @__PURE__ */ new Set();
    const doc = parseMarkdown(file, text);
    const body = doc.lines.filter((_, i) => !doc.inCode[i]).join("\n");
    const destination = /\]\(\s*<?([^\s)#?>]+)(?:[?#][^\s)>]*)?>?(?:\s+"[^"]*")?\s*\)/g;
    mentions.set(file, body.replace(destination, "]"));
    for (const m of prose(body).matchAll(destination)) {
      const path = m[1];
      if (!path || /^(?:[a-z]+:|\/)/i.test(path)) continue;
      try {
        paths.add(posix2.join(posix2.dirname(file), decodeURIComponent(path)));
      } catch {
      }
    }
    targets.set(file, paths);
  }
  for (const [unit, fromPlugin] of units2) {
    const plugin = unit.slice(0, unit.length - fromPlugin.length - 1);
    const skills = /* @__PURE__ */ new Set();
    let outside = false;
    for (const t of texts) {
      if (t.file.startsWith(`${unit}/`) || t.file === unit) continue;
      if (basename3(t.file) === "CHANGELOG.md" || /(^|\/)README\.md$/.test(t.file)) continue;
      if (t.file.startsWith("docs/")) continue;
      if (!((mentions.get(t.file) ?? t.text).includes(fromPlugin) || [...targets.get(t.file) ?? []].some(
        (path) => path === unit || path.startsWith(unit + "/")
      )))
        continue;
      const skill = new RegExp(`^${escapeRegExp(plugin)}/skills/([^/]+)/`).exec(t.file)?.[1];
      if (skill) skills.add(skill);
      else outside = true;
    }
    if (skills.size === 1 && !outside) {
      const [skill] = [...skills];
      report.add(
        "ROOT_ONE_SKILL",
        unit,
        void 0,
        `Only ${skill} reads ${fromPlugin}, and nothing else in the plugin does.`,
        `Move it into skills/${skill}/ (references/, assets/ or scripts/) and point to it from there, or list it under keep if more readers are coming.`
      );
    }
  }
}
function generatedFiles(root2) {
  const file = soloSettings(root2);
  if (!file) return /* @__PURE__ */ new Set();
  const value = readToml(readFileSync8(join10(root2, file), "utf8"))[""]?.protected_paths;
  return new Set(Array.isArray(value) ? value : []);
}
function checkDuplicates(root2, markdown, report) {
  const generated = generatedFiles(root2);
  const byText = /* @__PURE__ */ new Map();
  for (const t of markdown) {
    if (isHistoryOrTest(t.file) || t.text.split("\n").filter((l) => l.trim()).length < 10) continue;
    if (/^plugins\/[^/]+\/server\/data\/(user-input\.md|visual-reports\.md|visual-report-build\.md)$/.test(
      t.file
    ))
      continue;
    byText.set(t.text, [...byText.get(t.text) ?? [], t.file]);
  }
  for (const group of byText.values()) {
    const loose = group.filter((file) => !generated.has(file));
    const [a, b] = group;
    const pair = group.length === 2 && a !== void 0 && b !== void 0 && [a, b].some((f) => !f.includes("/")) && [a, b].some((f) => new RegExp(`^plugins/[^/]+/${escapeRegExp(basename3(a))}$`).test(f));
    if (group.length < 2 || loose.length < 2 || pair) continue;
    const [first, ...rest] = loose;
    report.add(
      "COPY_DUPLICATE",
      first ?? "",
      void 0,
      `${[first, ...rest].join(" and ")} are the same text, and nothing keeps them the same.`,
      "Keep one and link to it, or generate the others in the build and list them under protected_paths."
    );
  }
}
function checkCopy(texts, kind, report) {
  for (const t of texts) {
    if (isHistoryOrTest(t.file) || !PROSE.test(t.file)) continue;
    const isPublic = isPublicCopy(t.file, kind);
    const doc = MARKDOWN.test(t.file) ? parseMarkdown(t.file, t.text) : null;
    t.text.split("\n").forEach((line, i) => {
      if (doc?.inCode[i]) return;
      const words = doc ? prose(line) : line;
      if (isPublic && OWNER_DESCRIBED.test(words))
        report.add(
          "COPY_OWNER",
          t.file,
          i + 1,
          "Public copy describes the person behind the work.",
          "Say what the product does; anything about its maker comes from their own words."
        );
      const weak = MARKDOWN.test(t.file) ? WEAK_COPY.exec(words.replace(/"[^"]*"|“[^”]*”/g, "")) : null;
      if (weak)
        report.add(
          "COPY_WEAK",
          t.file,
          i + 1,
          `"${weak[1]}" is a stock phrase or a hedge.`,
          "Say the specific thing it stands for, or cut it."
        );
    });
  }
}
function isPublicRepository(root2) {
  const check = join10(root2, ".github", "workflows", "check.yml");
  const hostedOnly = existsSync10(check) && isHostedOnly(readFileSync8(check, "utf8"));
  const s = current();
  return s.workflow === "solo" ? hostedOnly : !s.marketplace || hostedOnly;
}
function isShippedOrPublic(file, kind, isPublicRepo) {
  if (isPublicRepo) return true;
  if (file.startsWith("plugins/")) return true;
  if (kind === "site")
    return /^(?:web\/)?(?:src|content|public|pages|app)\//.test(file) || /^(?:web\/)?index\.html$/.test(file) || /(^|\/)README[^/]*\.mdx?$/i.test(file);
  if (kind === "app") return /^(?:web\/)?(?:src|content|public|pages|app)\//.test(file);
  return false;
}
function isSidecutProfileFile(file) {
  return file === "src/server/sidecut-profile.ts" || file === "plugins/sidecut-agentskills/assets/profiles/sidecut.md" || file.startsWith("plugins/sidecut-agentskills/assets/templates/ci/sidecut/") || file.startsWith("plugins/sidecut-agentskills/assets/templates/solo/");
}
function isGeneratedBundleOrLock(file, generated) {
  return generated.has(file) || file === "package-lock.json" || /^plugins\/[^/]+\/server\/(?:index\.mjs|THIRD_PARTY_LICENSES\.txt)$/.test(file) || /^plugins\/[^/]+\/scripts\/(?:server\.mjs|THIRD_PARTY_LICENSES\.txt)$/.test(file) || /^plugins\/[^/]+\/codex\/agents\//.test(file);
}
var PLACEHOLDER_HOME_USERS = /* @__PURE__ */ new Set([
  "you",
  "user",
  "username",
  "name",
  "me",
  "example",
  "alice",
  "myuser"
]);
var HOME_PATH_PATTERNS = [
  {
    kind: "mac",
    re: /(?:^|[\s"'`(=:,]|file:\/\/)(\/Users\/([^/\s"'`),;:]+))(?=\/|[\s"'`),;:]|$)/g
  },
  {
    kind: "tilde",
    re: /(?:^|[\s"'`(=:,])(~\/(?:Developer|Desktop|Documents|Downloads)\/([^\s"'`),;]+))/g
  },
  {
    kind: "linux",
    re: /(?:^|[\s"'`(=:,]|file:\/\/)(\/home\/([a-z][a-z0-9._-]*)\/[^\s"'`),;]*)/g
  },
  {
    kind: "win",
    re: /(?:^|[\s"'`(=:,])([A-Za-z]:\\{1,2}Users\\{1,2}([^\\\s"'`),;]+)\\{1,2}[^\s"'`),;]*)/g
  }
];
var LOCAL_HOST_PATTERNS = [
  /(?:^|[\s"'`(=:@/])([a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9-]+)*\.(?:ts\.net|home\.arpa))(?![.\w-])/gi,
  /(?:https?:\/\/|wss?:\/\/|ssh:\/\/|(?<![\w-])[\w-]+@)([a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9-]+)*\.local)(?=[:/\s"'`),;]|$)/gi,
  /(?<![.\w-])([a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9-]+)*\.local)(?=:\d+\b)/gi,
  /(?<![.\w-])((?!solo-workflow\.local\b|docker-compose\.local\b)[a-z0-9]+(?:-[a-z0-9]+)+\.local)(?![.\w-])/gi
];
var EXAMPLE_HOST = /(?:\.(?:example|invalid|test)|(?:^|\.)(?:tail(?:0000|1234|xxxx)|example)\.(?:ts\.net|home\.arpa|local))$/i;
var REAL_TEST_FILE = /(?:^|\/)(?:tests?|__tests__|e2e)\/|^fixtures\/|\.(?:test|spec)\.[cm]?[jt]sx?$/i;
var HISTORY_DIR = /^(?:docs\/)?(?:archive|records|[\w-]*history)\//i;
var PRIVATE_SITE_PATTERNS = [
  ...SIDECUT_PRIVATE_SITE_PATTERNS,
  /https?:\/\/lovable\.dev\/projects\/[^\s"'`),;]+/gi,
  /https?:\/\/[a-z0-9-]+-[a-z0-9]{9}-[a-z0-9-]+\.vercel\.app\b[^\s"'`),;]*/gi,
  /https?:\/\/[a-z0-9.-]+\.internal\b[^\s"'`),;]*/gi,
  /https?:\/\/(?:10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+)(?::\d+)?[^\s"'`),;]*/g
];
function effectiveRepoName(root2) {
  if (repoOwner(root2)) return repoName(root2);
  const pluginsDir = join10(root2, "plugins");
  if (existsSync10(pluginsDir)) {
    const ids = readdirSync6(pluginsDir).filter((n) => n !== ".DS_Store");
    if (ids.length === 1 && ids[0]) {
      try {
        const manifest = JSON.parse(
          readFileSync8(join10(pluginsDir, ids[0], ".claude-plugin", "plugin.json"), "utf8")
        );
        const fromManifest = /\/([\w.-]+?)(?:\.git)?$/.exec(String(manifest.repository ?? ""))?.[1];
        if (fromManifest) return fromManifest;
      } catch {
      }
    }
  }
  return repoName(root2);
}
function runnerHostnames(fleet) {
  const owner = fleet?.owners.get("runners");
  if (!fleet || !owner || owner.repo === "*") return { owner: "", names: [] };
  const text = fleet.read(owner.repo, owner.path);
  if (!text) return { owner: owner.repo, names: [] };
  try {
    const data = JSON.parse(text);
    const raw = [
      ...data.host_runners?.names ?? [],
      ...data.windows_runner?.names ?? [],
      ...data.windows_runner?.light_runners ?? [],
      ...(data.repo_runners ?? []).map((r) => r.name)
    ];
    return {
      owner: owner.repo,
      names: [...new Set(raw.filter((v) => typeof v === "string" && v.length > 0))]
    };
  } catch {
    return { owner: owner.repo, names: [] };
  }
}
function isAllowedHomePath(hit, segment, pathKind, repoKind2) {
  if (segment.startsWith("<")) return true;
  if (pathKind === "tilde") return false;
  const lower = segment.toLowerCase();
  if (PLACEHOLDER_HOME_USERS.has(lower)) return true;
  if (pathKind === "mac") return lower === "shared" || lower === "runner";
  if (pathKind === "linux")
    return lower === "runner" || repoKind2 === "ops" && /^\/home\/ci-(?:admin|runner)\//.test(hit);
  return lower === "public" || lower === "default";
}
function checkLeaks(root2, kind, texts, fleet, report) {
  const generated = generatedFiles(root2);
  const isPublicRepo = isPublicRepository(root2);
  const me = effectiveRepoName(root2);
  const runners = runnerHostnames(fleet);
  const checkRunnerHosts = kind !== "ops" && me !== runners.owner;
  const fleetRunnerRe = checkRunnerHosts && runners.names.length > 0 ? new RegExp(`\\b(${runners.names.map(escapeRegExp).join("|")})\\b`, "g") : null;
  for (const t of texts) {
    if (REAL_TEST_FILE.test(t.file) || !t.file.startsWith("plugins/") && HISTORY_DIR.test(t.file) || isGeneratedBundleOrLock(t.file, generated))
      continue;
    const profileFile = isSidecutProfileFile(t.file);
    const shippedOrPublic = isShippedOrPublic(t.file, kind, isPublicRepo);
    const meLower = me.toLowerCase();
    const packs = SOLO_SETTINGS_FILE.test(t.file) ? packsLines(t.text) : /* @__PURE__ */ new Set();
    t.text.split("\n").forEach((line, i) => {
      if ((shippedOrPublic || kind === "data") && !profileFile) {
        for (const { re, kind: pathKind } of HOME_PATH_PATTERNS) {
          re.lastIndex = 0;
          for (const m of line.matchAll(re)) {
            const hit = m[1] ?? m[0];
            const segment = m[2] ?? "";
            if (isAllowedHomePath(hit, segment, pathKind, kind)) continue;
            report.add(
              "LEAK_PATH",
              t.file,
              i + 1,
              `Hard-coded home-directory path "${hit}" only works on one machine.`,
              "Use a relative path, environment variable or placeholder instead."
            );
            break;
          }
        }
      }
      const hostPatterns = [
        ...LOCAL_HOST_PATTERNS,
        ...checkRunnerHosts && !profileFile ? SIDECUT_RUNNER_HOST_PATTERNS : [],
        ...fleetRunnerRe && !profileFile ? [fleetRunnerRe] : []
      ];
      for (const re of hostPatterns) {
        re.lastIndex = 0;
        let blocked = false;
        for (const m of line.matchAll(re)) {
          const host = m[1] ?? m[0];
          if (/\.orb\.local$/i.test(host) || EXAMPLE_HOST.test(host)) continue;
          report.add(
            "LEAK_HOSTNAME",
            t.file,
            i + 1,
            `Names local machine or runner hostname "${host}".`,
            "Remove the machine or runner hostname from committed files."
          );
          blocked = true;
          break;
        }
        if (blocked) break;
      }
      if (!shippedOrPublic || profileFile) return;
      SIDECUT_PRIVATE_GITHUB_LINK.lastIndex = 0;
      for (const m of line.matchAll(SIDECUT_PRIVATE_GITHUB_LINK)) {
        const repo = (m[2] ?? "").replace(/[.,;:!?]+$/, "").replace(/\.git$/i, "").replace(/[.,;:!?]+$/, "");
        const lowerRepo = repo.toLowerCase();
        if (!lowerRepo || PUBLIC_SIDECUT_REPOS.has(lowerRepo)) continue;
        if (lowerRepo === HOUSE_RULES.repo && HOUSE_RULES_SOURCE.test(line) && packs.has(i))
          continue;
        if (isPublicRepo && lowerRepo === meLower) continue;
        if (!isPublicRepo && kind !== "site" && lowerRepo === meLower) continue;
        report.add(
          "LEAK_LINK",
          t.file,
          i + 1,
          `Links to private repository "${m[1]}/${repo}" in a file that ships or is public.`,
          "Link only to public repositories or move the reference to internal docs."
        );
        break;
      }
      for (const re of PRIVATE_SITE_PATTERNS) {
        re.lastIndex = 0;
        const m = re.exec(line);
        if (m) {
          report.add(
            "LEAK_LINK",
            t.file,
            i + 1,
            `Links to private or internal site "${m[0]}" in a file that ships or is public.`,
            "Use a public URL or move the link to internal docs."
          );
          break;
        }
      }
    });
  }
}
function namesOf(repo, prefix) {
  const short = prefix && repo.startsWith(prefix) ? repo.slice(prefix.length) : repo;
  const title = short.split("-").map((w) => w.length <= 2 ? w.toUpperCase() : `${w[0]?.toUpperCase()}${w.slice(1)}`).join(" ");
  const brand = current().brand;
  return [.../* @__PURE__ */ new Set([repo, title, brand ? `${brand} ${title}` : title])].filter(
    (n) => n.length > 3
  );
}
function labelsIn(value, key = "") {
  if (typeof value === "string")
    return /^(label|light_label|labels|name|names)$/.test(key) && /^[a-z][\w]*-[\w-]+$/.test(value) ? [value] : [];
  if (Array.isArray(value)) return value.flatMap((v) => labelsIn(v, key));
  if (value && typeof value === "object")
    return Object.entries(value).flatMap(([k, v]) => labelsIn(v, k));
  return [];
}
function detectors(root2, fleet, me, report) {
  const found = [];
  const unread = [];
  const source = (fact) => {
    const owner = fleet.owners.get(fact);
    if (!owner) return null;
    const text = owner.repo === "*" ? null : fleet.read(owner.repo, owner.path);
    return { ...owner, text };
  };
  const missing = (fact) => fact !== null && fact.repo !== "*" && fact.repo !== me;
  const runners = source("runners");
  if (runners && missing(runners) && runners.text === null)
    unread.push(`runners (no ${runners.repo} checkout)`);
  if (runners?.text && runners.repo !== me) {
    let labels = [];
    try {
      labels = [...new Set(labelsIn(JSON.parse(runners.text)))];
    } catch {
      unread.push("runners (its file is not JSON)");
    }
    const names = labels.map(escapeRegExp).join("|");
    const inList = labels.length ? new RegExp(
      `\\[[^\\]\\n]*,[^\\]\\n]*(?<![\\w.-])(${names})(?![\\w.-])[^\\[\\n]*\\](?!\\()|\\[[^\\]\\n]*(?<![\\w.-])(${names})(?![\\w.-])[^\\[\\n]*,[^\\[\\n]*\\](?!\\()`
    ) : null;
    const inCode = labels.length ? new RegExp(`\`(${names})\``) : null;
    const runsOn = labels.length ? new RegExp(`runs-on:\\s*(${names})\\b`) : null;
    found.push({
      fact: "runners",
      owner: runners.repo,
      path: runners.path,
      find: (line) => {
        const m = inList?.exec(line) ?? runsOn?.exec(line) ?? (/\brunners?\b|\blabels?\b|self-hosted|\blanes?\b/i.test(line) ? inCode?.exec(line) : null);
        return m ? `the runner label "${m[1] ?? m[2]}"` : null;
      }
    });
  }
  const ports = source("ports");
  if (ports && missing(ports) && ports.text === null)
    unread.push(`ports (no ${ports.repo} checkout)`);
  if (ports?.text && ports.repo !== me) {
    const holder = /* @__PURE__ */ new Map();
    for (const [repo, values2] of Object.entries(readToml(ports.text)))
      for (const port of Object.values(values2))
        if (typeof port === "number") holder.set(port, repo);
    found.push({
      fact: "ports",
      owner: ports.repo,
      path: ports.path,
      find: (line) => {
        for (const m of line.matchAll(
          /\b(?:localhost|127\.0\.0\.1|0\.0\.0\.0):(\d{2,5})\b|\bports? (\d{4,5})\b/gi
        )) {
          const port = Number(m[1] ?? m[2]);
          const of = holder.get(port);
          if (of && of !== me) return `port ${port}, reserved for ${of}`;
        }
        return null;
      }
    });
  }
  const versioned = /* @__PURE__ */ new Map();
  const pins = source("plugin-pins");
  if (pins?.text && pins.repo !== me) {
    try {
      for (const [plugin, entry] of Object.entries(
        JSON.parse(pins.text)
      )) {
        const repo = entry.repo?.split("/")[1] ?? plugin;
        if (repo === me) continue;
        for (const name of [plugin, repo])
          versioned.set(name, { fact: "plugin-pins", owner: pins.repo, path: pins.path });
      }
    } catch {
      unread.push("plugin-pins (its file is not JSON)");
    }
  } else if (pins && missing(pins)) {
    const plugins = [...fleet.kinds].filter(([repo, kind]) => kind === "plugin" && repo !== me);
    if (plugins.length === 0) unread.push(`plugin-pins (no ${pins.repo} checkout)`);
    else
      report.notes.push(
        `Plugin versions checked against the repo index only: no ${pins.repo} checkout, so a plugin the index doesn't name isn't checked.`
      );
    for (const [repo] of plugins)
      versioned.set(repo, { fact: "plugin-pins", owner: pins.repo, path: pins.path });
  }
  const actions = source("ci-actions");
  if (actions && actions.repo !== me && actions.repo !== "*")
    versioned.set(actions.repo, { fact: "ci-actions", owner: actions.repo, path: actions.path });
  const prefix = current().prefix;
  for (const [repo, where] of versioned) {
    const names = namesOf(repo, prefix).map(escapeRegExp).join("|");
    const re = new RegExp(`(?<![\\w-])(${names})(?:@| v| version |#v| )v?(\\d+\\.\\d+\\.\\d+)\\b`);
    found.push({
      ...where,
      find: (line) => {
        const m = re.exec(line);
        return m ? `${m[1]} ${m[2]}` : null;
      }
    });
  }
  const gate = fleet.owners.get("merge-gate");
  const kept = soloSettings(root2);
  const settings = join10(root2, kept ?? gate?.path ?? SOLO_FILE);
  if (gate?.repo === "*" && kept && existsSync10(settings)) {
    const value = readToml(readFileSync8(settings, "utf8"))[""]?.required_checks;
    const checks = Array.isArray(value) ? value : [];
    const names = new RegExp(`\`(${checks.map(escapeRegExp).join("|")})\``, "g");
    found.push({
      fact: "merge-gate",
      owner: me,
      path: kept,
      find: (line) => {
        if (!checks.length || !/merge gate|required[ _]checks?/i.test(line)) return null;
        const listed = [...new Set([...line.matchAll(names)].map((m) => m[1]))];
        return listed.length >= 2 ? `the required checks ${listed.map((c) => `\`${c}\``).join(", ")}` : null;
      }
    });
  }
  if (unread.length) report.notes.push(`Owned facts not checked: ${unread.join(", ")}.`);
  return found;
}
function checkOwnedFacts(root2, markdown, texts, fleet, report) {
  if (current().workflow !== "solo") return;
  if (!fleet) {
    report.notes.push(
      "Owned facts and the repo index not checked: the fleet's data checkout isn't beside this repo (set SIDECUT_HOME to it)."
    );
    return;
  }
  const me = repoName(root2);
  const finders = detectors(root2, fleet, me, report);
  for (const t of markdown) {
    if (isHistoryOrTest(t.file)) continue;
    t.text.split("\n").forEach((line, i) => {
      for (const d of finders) {
        if (d.owner === me && t.file === d.path) continue;
        const what = d.find(line);
        if (!what) continue;
        const where = d.owner === me ? d.path : `${d.path} in ${d.owner}`;
        report.add(
          d.fact === "ports" ? "OWNED_PORT" : "OWNED_FACT",
          t.file,
          i + 1,
          `Writes out ${what}, which ${where} owns, so this copy goes stale when it changes.`,
          `Point to ${where} instead of repeating the value.`
        );
      }
    });
  }
  checkPortsTaken(texts, fleet, me, report);
}
var PORT_IN_CODE = /\b(?:localhost|127\.0\.0\.1|0\.0\.0\.0):(\d{4,5})\b|(?<![a-z])port(?![a-z])[^\w\n]{0,12}(\d{4,5})\b/gi;
var DEFAULT_PORTS = /* @__PURE__ */ new Set([
  3e3,
  3001,
  4e3,
  4173,
  4200,
  4321,
  5e3,
  5173,
  5432,
  6379,
  8e3,
  8080,
  8443,
  8888,
  9e3,
  27017
]);
function checkPortsTaken(texts, fleet, me, report) {
  const owner = fleet.owners.get("ports");
  if (!owner || owner.repo === "*" || owner.repo === me) return;
  const text = fleet.read(owner.repo, owner.path);
  if (text === null) return;
  const holder = /* @__PURE__ */ new Map();
  for (const [repo, values2] of Object.entries(readToml(text)))
    for (const port of Object.values(values2)) if (typeof port === "number") holder.set(port, repo);
  const where = `${owner.path} in ${owner.repo}`;
  for (const t of texts) {
    if (MARKDOWN.test(t.file) || PROSE.test(t.file) || isHistoryOrTest(t.file)) continue;
    t.text.split("\n").forEach((line, i) => {
      for (const m of line.matchAll(PORT_IN_CODE)) {
        const port = Number(m[1] ?? m[2]);
        const of = holder.get(port);
        if (!of || of === me || DEFAULT_PORTS.has(port)) continue;
        report.add(
          "PORT_TAKEN",
          t.file,
          i + 1,
          `Uses port ${port}, which ${where} reserves for ${of}, so the two can't run at once.`,
          `Use a port ${where} reserves for ${me}, or reserve a free one there first.`
        );
        return;
      }
    });
  }
}

// src/server/check/repo/solo.ts
import { existsSync as existsSync11, readdirSync as readdirSync7, readFileSync as readFileSync9 } from "node:fs";
import { homedir } from "node:os";
import { join as join11 } from "node:path";
var PACK_FIELDS = ["source", "ref", "path", "pack"];
var FULL_SHA = /^[0-9a-f]{40}$/;
var SOLO_RELEASE_TAG = "v2.28.0";
var PUBLISH_PIN = /SidecutStudio\/sidecut-agentskills\/\.github\/workflows\/publish-plugin\.ya?ml@([\w.-]+)(?:\s+#\s*(v?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?))?/;
function isGitSource(source) {
  return /^(https?|ssh|git|file):\/\//.test(source) || /^[\w.-]+@[\w.-]+:/.test(source) || /\.git\/?$/.test(source);
}
function usable(e, team) {
  if (Object.keys(e).some((k) => !PACK_FIELDS.includes(k))) return false;
  if (typeof e.source !== "string" || !e.source.trim()) return false;
  for (const k of ["ref", "path"])
    if (k in e && (typeof e[k] !== "string" || !e[k].trim())) return false;
  if ("pack" in e && !(typeof e.pack === "string" || Array.isArray(e.pack) && e.pack.length > 0 && e.pack.every((p) => typeof p === "string")))
    return false;
  const git2 = isGitSource(e.source);
  if (git2 && !e.ref) return false;
  if (!git2 && ("ref" in e || "path" in e)) return false;
  if (!git2 && (e.source.startsWith("/") || e.source.split("/").includes(".."))) return false;
  if (!git2 && team && e.source.startsWith("~/")) return false;
  if ("path" in e && (e.path.startsWith("/") || e.path.split("/").includes("..")))
    return false;
  return true;
}
var trim = (s) => s.replace(/\/+$/, "");
var HOME_REPO = new RegExp(`(^|[/:])SidecutStudio/${HOUSE_RULES.repo}(\\.git)?/?$`);
function picksHouseRules(folder, pack) {
  const f = trim(folder);
  const names = pack === void 0 ? null : [pack].flat().map(String);
  if (f === HOUSE_RULES.path || f.endsWith(`/${HOUSE_RULES.path}`))
    return names === null || names.includes(HOUSE_RULES.pack);
  if (f === `${HOUSE_RULES.path}/${HOUSE_RULES.pack}` || f.endsWith(`/${HOUSE_RULES.path}/${HOUSE_RULES.pack}`))
    return names === null || names.includes(HOUSE_RULES.pack);
  return false;
}
function houseRulesPin(p, team = true) {
  if (!usable(p, team)) return null;
  const source = p.source;
  if (isGitSource(source)) {
    if (!HOME_REPO.test(trim(source))) return null;
    if (typeof p.path !== "string" || !picksHouseRules(p.path, p.pack)) return null;
    return { ref: p.ref };
  }
  return picksHouseRules(source, p.pack) ? { ref: null } : null;
}
var VERSION = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;
var isVersionTag = (ref) => VERSION.test(ref);
function olderTag(a, b) {
  const x = VERSION.exec(a);
  const y = VERSION.exec(b);
  if (!x || !y) return false;
  for (let i = 1; i <= 3; i++) {
    const d = Number(x[i]) - Number(y[i]);
    if (d !== 0) return d < 0;
  }
  const [pa, pb] = [x[4], y[4]];
  if (pa && !pb) return true;
  if (!pa || !pb) return false;
  const ia = pa.split(".");
  const ib = pb.split(".");
  for (let i = 0; i < Math.max(ia.length, ib.length); i++) {
    const [u, v] = [ia[i], ib[i]];
    if (u === void 0) return true;
    if (v === void 0) return false;
    if (u === v) continue;
    const [nu, nv] = [/^\d+$/.test(u), /^\d+$/.test(v)];
    if (nu && nv) return Number(u) < Number(v);
    if (nu !== nv) return nu;
    return u < v;
  }
  return false;
}
var VERSION_LINE = /^#\s*solo-template-version:\s*(\d+)\s*$/m;
function soloTemplateVersion(text) {
  const head = text.split("\n");
  const end = head.findIndex((line) => line.trim() !== "" && !line.trimStart().startsWith("#"));
  const match = VERSION_LINE.exec(head.slice(0, end === -1 ? head.length : end).join("\n"));
  return match ? Number(match[1]) : void 0;
}
var SOLO_TEMPLATE_VERSION = soloTemplateVersion(readFileSync9(join11(templatesRoot, "solo", SOLO_FILE + ".tmpl"), "utf8")) ?? 1;
function checkSoloStart(root2, report) {
  let text;
  try {
    text = readFileSync9(join11(root2, SOLO_FILE), "utf8");
  } catch {
    return;
  }
  const found = soloTemplateVersion(text);
  const version = found ?? 1;
  const on = found === void 0 ? "has no `# solo-template-version` line, which Solo reads as template version 1" : `is on Solo settings template version ${version}`;
  if (version < SOLO_TEMPLATE_VERSION)
    report.add(
      "SOLO_TEMPLATE",
      SOLO_FILE,
      1,
      `${SOLO_FILE} ${on}; this release writes version ${SOLO_TEMPLATE_VERSION}, whose newer keys (such as the reviewer model tiers) Solo still asks about.`,
      "`solo config` lists them as new_settings; answer them with `solo config --answer key=value --write`, which raises the version line, and match the keys Home's Solo baseline sets."
    );
  if (!existsSync11(join11(root2, "docs", "context-packs")))
    report.add(
      "STARTER_DOCS",
      "docs/context-packs/",
      void 0,
      "There is no docs/context-packs/ folder, so `solo packs` has none of this repo's own rules to match a change against.",
      "Start it with a README.md that lists the packs and one pack folder holding a rule this repo already follows; a new repo from the template shows the shape."
    );
}
function layers(root2, file) {
  const local = file === SOLO_LEGACY_FILE ? [SOLO_LEGACY_LOCAL_FILE, SOLO_LOCAL_FILE] : [SOLO_LOCAL_FILE];
  const config = process.env.XDG_CONFIG_HOME || join11(homedir(), ".config");
  const files = [
    { path: join11(root2, file), file, team: true },
    ...local.map((f) => ({ path: join11(root2, f), file: f, team: false })),
    {
      path: join11(config, "solo", "preferences.toml"),
      file: "~/.config/solo/preferences.toml",
      team: false
    }
  ];
  const out = [];
  const unreadable = [];
  for (const f of files) {
    if (!existsSync11(f.path)) continue;
    try {
      const packs = parse(readFileSync9(f.path, "utf8")).packs;
      const list = Array.isArray(packs) ? packs.filter((p) => p && typeof p === "object" && !Array.isArray(p)) : [];
      out.push({ file: f.file, team: f.team, packs: list });
    } catch {
      unreadable.push(f.file);
    }
  }
  return { layers: out, unreadable };
}
function publishPins(root2) {
  const dir = join11(root2, ".github", "workflows");
  if (!existsSync11(dir)) return [];
  const pins = [];
  for (const name of readdirSync7(dir).filter((n) => /\.ya?ml$/.test(n)).sort()) {
    for (const line of readFileSync9(join11(dir, name), "utf8").split("\n")) {
      if (line.trimStart().startsWith("#")) continue;
      const m = PUBLISH_PIN.exec(line);
      if (m) pins.push({ file: `.github/workflows/${name}`, ref: m[1] ?? "", version: m[2] });
    }
  }
  return pins;
}
function releasePin(pin) {
  const tag = FULL_SHA.test(pin.ref) || /^[0-9a-f]{7,39}$/.test(pin.ref) ? pin.version : pin.ref;
  if (tag === void 0) return "sha";
  if (!isVersionTag(tag)) return "ok";
  return olderTag(tag, SOLO_RELEASE_TAG) ? "old" : "ok";
}
var pinName = (p) => /^[0-9a-f]{7,40}$/.test(p.ref) ? `${p.ref.slice(0, 7)}${p.version ? ` (${p.version})` : ""}` : p.ref;
var shaNote = (p) => `${p.file} pins publish-plugin.yml at commit ${p.ref.slice(0, 7)} with no \`# vX.Y.Z\` comment, so it can't be compared with ${SOLO_RELEASE_TAG}; add the version comment, and make sure its release script reads ${SOLO_FILE} before the settings move.`;
function checkSoloSettings(root2, report) {
  if (current().workflow !== "solo") return;
  const file = soloSettings(root2);
  if (!file) return;
  const pins = publishPins(root2);
  if (file === SOLO_LEGACY_FILE) {
    const old = pins.filter((p) => releasePin(p) === "old");
    for (const p of pins) if (releasePin(p) === "sha") report.notes.push(shaNote(p));
    const first = old.length ? `First move ${old.map((p) => `${p.file}'s publish-plugin.yml pin (${pinName(p)})`).join(" and ")} to ${SOLO_RELEASE_TAG} or later, since an older release script reads only ${SOLO_LEGACY_FILE}. Then run` : "Run";
    report.add(
      "SOLO_LEGACY",
      SOLO_LEGACY_FILE,
      void 0,
      `Solo's settings are still in ${SOLO_LEGACY_FILE}, which Solo reads for one more release.`,
      `${first} \`solo config --migrate\`, then \`--write\` once the diff looks right; it moves them to ${SOLO_FILE}.`
    );
  } else {
    checkSoloStart(root2, report);
    if (existsSync11(join11(root2, SOLO_LEGACY_FILE)))
      report.add(
        "SOLO_LEGACY",
        SOLO_LEGACY_FILE,
        void 0,
        `${SOLO_LEGACY_FILE} sits beside ${SOLO_FILE}; Solo reads only ${SOLO_FILE} and lists the old file as stale.`,
        `Delete ${SOLO_LEGACY_FILE} once its settings are in ${SOLO_FILE}.`
      );
    for (const p of pins) {
      const kind = releasePin(p);
      if (kind === "old")
        report.add(
          "SOLO_RELEASE_PIN",
          p.file,
          void 0,
          `The shared publish workflow is pinned at ${pinName(p)}, whose release script reads only ${SOLO_LEGACY_FILE}, but this repo's settings are in ${SOLO_FILE}, so the release fails.`,
          `Pin SidecutStudio/sidecut-agentskills/.github/workflows/publish-plugin.yml at ${SOLO_RELEASE_TAG} or later.`
        );
      else if (kind === "sha") report.notes.push(shaNote(p));
    }
  }
  const { layers: found, unreadable } = layers(root2, file);
  for (const f of unreadable)
    report.add(
      "SOLO_PACKS",
      f,
      void 0,
      `${f} isn't TOML, so its [[packs]] can't be read.`,
      "Fix the file so Solo can read it."
    );
  const where = `${HOUSE_RULES.repo}'s ${HOUSE_RULES.path}/${HOUSE_RULES.pack}`;
  const pinned = found.flatMap(
    (l) => l.packs.flatMap((p) => {
      const pin = houseRulesPin(p, l.team);
      return pin ? [{ ...pin, layer: l }] : [];
    })
  );
  const isPublic = PUBLIC_SIDECUT_REPOS.has(repoName(root2).toLowerCase());
  const committed = pinned.filter((p) => p.layer.team);
  if (isPublic && committed.length)
    report.add(
      "SOLO_PACKS_PUBLIC",
      file,
      void 0,
      `This public repo pins ${where} in its committed ${file}, which publishes the private source.`,
      `Move the [[packs]] entry to ${SOLO_LOCAL_FILE} (gitignored) or ~/.config/solo/preferences.toml.`
    );
  const how = `A private repo pins it under [[packs]] in ${file}; a public one in ${SOLO_LOCAL_FILE} or ~/.config/solo/preferences.toml only, so the private source isn't published, and its CI, which has neither, is expected to show this advisory. Use source = Home's repo, ref = "${HOUSE_RULES.tag}", path = "${HOUSE_RULES.path}", pack = "${HOUSE_RULES.pack}".`;
  if (pinned.length === 0) {
    if (unreadable.length === 0 || found.length > 0)
      report.add(
        "SOLO_PACKS",
        file,
        void 0,
        `The Solo settings don't pin the house-rules pack (${where}).`,
        how
      );
    return;
  }
  const refs = pinned.map((p) => p.ref);
  if (refs.some((ref) => ref === null || isVersionTag(ref) && !olderTag(ref, HOUSE_RULES.tag)))
    return;
  const tags = refs.filter((r) => r !== null && isVersionTag(r));
  if (tags.length === refs.length)
    report.add(
      "SOLO_PACKS",
      file,
      void 0,
      `The house-rules pack is pinned at ${tags.join(", ")}, older than ${HOUSE_RULES.tag}.`,
      how
    );
  else
    report.add(
      "SOLO_PACKS",
      file,
      void 0,
      `The house-rules pack is pinned at ${refs.join(", ")}, which can't be compared with ${HOUSE_RULES.tag}${refs.some((r) => r && FULL_SHA.test(r)) ? " (a commit)" : ""}.`,
      `Pin a release tag, ${HOUSE_RULES.tag} or newer. ${how}`
    );
}

// src/server/check/core/kinds.ts
var KINDS = ["plugin", "app", "marketplace", "ops", "site", "data"];
var DOC_JOBS = {
  "README.md": "what it is and how to use it, for the people who use it",
  "AGENTS.md": "the map, commands, layout, rules and decisions for agents working in it",
  "CLAUDE.md": "the one line `@AGENTS.md`",
  "PRODUCT.md": "who it's for and the decisions that shape it",
  "CHANGELOG.md": "what changed in each version",
  "docs/architecture.md": "its parts and where code and data live",
  "docs/development.md": "local setup and tests",
  "docs/shipping.md": "merging, deploys and dependencies",
  "docs/settings.md": "every setting and where it lives"
};
var DOC_SETS = {
  plugin: ["README.md", "AGENTS.md", "CLAUDE.md", "CHANGELOG.md"],
  app: [
    "README.md",
    "AGENTS.md",
    "CLAUDE.md",
    "PRODUCT.md",
    "docs/architecture.md",
    "docs/development.md",
    "docs/shipping.md",
    "docs/settings.md"
  ],
  site: ["README.md", "AGENTS.md", "CLAUDE.md", "PRODUCT.md"],
  marketplace: ["README.md", "AGENTS.md", "CLAUDE.md", "CHANGELOG.md"],
  ops: ["README.md", "AGENTS.md", "CLAUDE.md"],
  data: ["README.md"]
};
var OPTIONAL_DOCS = ["VOICE.md"];
var DOMAIN_DOC = /^docs\/(?:domain\.md|domain\/[a-z0-9-]+\.md|decisions\/\d{4}-[a-z0-9-]+\.md)$/;
var ALLOWED_DOC = /^(LICENSE|LICENCE|COPYING|SECURITY)(\.[\w-]+)?$/i;
function readJson(path) {
  try {
    return JSON.parse(readFileSync10(path, "utf8"));
  } catch {
    return null;
  }
}
var SITE_TOOLS = ["astro", "next", "@docusaurus/core", "vitepress", "@11ty/eleventy"];
var ROOT_MANIFESTS = [".claude-plugin/plugin.json", ".codex-plugin/plugin.json"];
function rootPluginManifest(root2) {
  if (existsSync12(join12(root2, "plugins"))) return null;
  if (!["skills", "commands"].some((dir) => existsSync12(join12(root2, dir)))) return null;
  return ROOT_MANIFESTS.find((file) => existsSync12(join12(root2, file))) ?? null;
}
function repoKind(root2, fleet, ships, report) {
  const rootPkg = readJson(join12(root2, "package.json"));
  const webPkg = readJson(join12(root2, "web", "package.json"));
  for (const [file, pkg2] of [
    ["package.json", rootPkg],
    ["web/package.json", webPkg]
  ]) {
    const declared = packageConfig(pkg2).kind;
    if (declared === void 0) continue;
    if (KINDS.includes(declared)) return { kind: declared, how: "declared" };
    report.add(
      "REPO_KIND",
      file,
      void 0,
      `The kind in ${file} is "${String(declared)}", which isn't a repo kind.`,
      `Use one of ${KINDS.join(", ")}.`
    );
  }
  const listed = fleet?.kinds.get(repoName(root2));
  if (listed && KINDS.includes(listed)) return { kind: listed, how: "listed" };
  if (ships || rootPluginManifest(root2)) return { kind: "plugin", how: "inferred" };
  const market = readJson(join12(root2, ".claude-plugin", "marketplace.json"));
  if (existsSync12(join12(root2, "bundled")) || (market?.plugins ?? []).length > 1)
    return { kind: "marketplace", how: "inferred" };
  if (existsSync12(join12(root2, ".github", "actions"))) return { kind: "ops", how: "inferred" };
  const hasSitemap = existsSync12(join12(root2, "public", "sitemap.xml")) || existsSync12(join12(root2, "web", "public", "sitemap.xml"));
  const pkg = rootPkg ?? webPkg;
  if (!pkg) {
    if (hasSitemap || existsSync12(join12(root2, "web", "index.html")))
      return { kind: "site", how: "inferred" };
    return { kind: "data", how: "inferred" };
  }
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  if (SITE_TOOLS.some((tool) => tool in deps) || hasSitemap)
    return { kind: "site", how: "inferred" };
  if (!rootPkg && webPkg && !existsSync12(join12(root2, "backend")) && !existsSync12(join12(root2, "server")) && !existsSync12(join12(root2, "api")))
    return { kind: "site", how: "inferred" };
  if (rootPkg?.private === true && !webPkg && !rootPkg.main && !rootPkg.bin && !rootPkg.exports && !rootPkg.workspaces && !rootPkg.scripts?.start && !["app", "src", "api", "backend", "server", "server.js"].some(
    (dir) => existsSync12(join12(root2, dir))
  ) && Object.keys(rootPkg.dependencies ?? {}).length === 0 && existsSync12(join12(root2, "fixtures")) && existsSync12(join12(root2, "records")))
    return { kind: "data", how: "inferred" };
  return { kind: "app", how: "inferred" };
}
function kindTemplate(kind, root2) {
  const solo = current().workflow === "solo";
  return renderFile(`kinds/${kind}.md.tmpl`, {
    workflowBlock: solo ? `

${root2 ? soloBlockOf(root2) : SOLO_BLOCK}` : ""
  });
}
function kindSections(kind) {
  const doc = parseMarkdown("AGENTS.md", kindTemplate(kind));
  return sections(doc).map((h) => h.text);
}
function docTemplate(kind, file, name, root2) {
  if (file === "AGENTS.md" && kind !== "data") return `${kindTemplate(kind, root2)}
`;
  return renderFile(`kinds/files/${file}.tmpl`, { name });
}
function isDoc(file) {
  return /\.(md|mdx|markdown)$/i.test(file) && (!file.includes("/") || file.startsWith("docs/"));
}
function checkDocSet(root2, kind, report) {
  const set = DOC_SETS[kind];
  const name = repoName(root2);
  if (kind !== "plugin")
    for (const file of set) {
      if (file === "CLAUDE.md" || existsSync12(join12(root2, file))) continue;
      const what = `${/^[aeiou]/.test(kind) ? "An" : "A"} ${kind} repo keeps ${file}: ${DOC_JOBS[file]}.`;
      const skeleton = docTemplate(kind, file, name, root2);
      report.add(
        "DOC_MISSING",
        file,
        void 0,
        `There is no ${file}. ${what}`,
        "Run `npm exec --no -- sidecut-sync --fix`, which starts it from the skeleton, then fill each section and drop the ones the repo has nothing for.",
        { what: `Started ${file} from the ${kind} skeleton.`, apply: (have) => have || skeleton }
      );
    }
  if (kind === "plugin" && !existsSync12(join12(root2, "docs", "domain.md")) && !existsSync12(join12(root2, "docs", "domain")))
    report.add(
      "STARTER_DOCS",
      "docs/domain.md",
      void 0,
      "There is no docs/domain.md, so the words the skills, tools and docs use for the same things are written down nowhere.",
      "Start docs/domain.md with a glossary of the terms the plugin uses (term, meaning, where it lives); a new repo from the template shows the shape."
    );
  const studio = current().workflow === "solo" ? SIDECUT_DOCS : [];
  const generated = generatedFiles(root2);
  const keeps = (file) => set.includes(file) || OPTIONAL_DOCS.includes(file) || ALLOWED_DOC.test(file) || generated.has(file) || // A plugin repo's layout names its release steps.
  kind === "plugin" && file === "RELEASING.md" || // Skill pages, which SKILL_DOCS checks, and the domain model and decision records.
  file.startsWith("docs/skills/") || ["app", "site", "plugin", "ops"].includes(kind) && DOMAIN_DOC.test(file) || studio.some((entry) => entry.endsWith("/") ? file.startsWith(entry) : file === entry);
  for (const file of repoFiles(root2).filter(isDoc))
    if (!keeps(file))
      report.add(
        "DOC_STRAY",
        file,
        void 0,
        `${file} isn't one of the ${kind} doc set's files (${[...set, ...OPTIONAL_DOCS].join(", ")}).`,
        "Merge it into one of the set's files, or delete it."
      );
}
function inOrder(have, want) {
  let at = 0;
  for (const name of have) if (name === want[at]) at++;
  return at === want.length;
}
function withSoloBlock(text, block) {
  const start = text.indexOf(SOLO_START);
  const end = text.indexOf(SOLO_END);
  if (start >= 0 && end > start)
    return text.slice(0, start) + block + text.slice(end + SOLO_END.length);
  return `${text.replace(/\s*$/, "")}

${block}
`;
}
function checkShape(root2, kind, report) {
  checkDocSet(root2, kind, report);
  const agents = join12(root2, "AGENTS.md");
  if (kind === "data") return;
  checkClaude(root2, report);
  checkSoloSettings(root2, report);
  if (!existsSync12(agents)) return;
  const text = readFileSync10(agents, "utf8");
  const found = sections(parseMarkdown(agents, text)).map((h) => h.text);
  const want = kindSections(kind);
  if (!inOrder(found, want)) {
    const missing = want.filter((name) => !found.includes(name));
    report.add(
      "SHAPE_SECTIONS",
      "AGENTS.md",
      void 0,
      missing.length > 0 ? `AGENTS.md has no ${missing.map((m) => `"${m}"`).join(", ")} section.` : `AGENTS.md has the ${kind} sections out of order.`,
      `Keep ${want.map((w) => `"${w}"`).join(", ")} in that order; the repo's own sections can go between them.`
    );
  }
  checkSoloBlock(root2, text, report);
}
function checkSoloBlock(root2, text, report, markersOnly = false) {
  const file = soloSettings(root2);
  if (current().workflow !== "solo" || file === null) return;
  const block = soloBlockOf(root2);
  if (text.includes(block)) return;
  const start = text.indexOf(SOLO_START);
  if (start < 0 && markersOnly) return;
  const end = text.indexOf(SOLO_END, start);
  const empty = start >= 0 && end > start && text.slice(start + SOLO_START.length, end).trim() === "";
  report.add(
    "SHAPE_SOLO",
    "AGENTS.md",
    void 0,
    empty ? `The ${SOLO_HEADINGS[0]} markers are empty, so agents aren't told to follow ${file}.` : start >= 0 ? `The ${SOLO_HEADINGS[0]} block isn't the current wording.` : `AGENTS.md has no ${SOLO_HEADINGS[0]} block.`,
    "Run `sidecut-sync --fix`, which writes the current block.",
    {
      what: `Wrote the current ${SOLO_HEADINGS[0]} block.`,
      apply: (have) => withSoloBlock(have, block)
    }
  );
}
function checkClaude(root2, report) {
  const path = join12(root2, "CLAUDE.md");
  const text = existsSync12(path) ? readFileSync10(path, "utf8") : null;
  if (text?.trim() === "@AGENTS.md") return;
  if (text?.split("\n").some((line) => line.trim() === "@AGENTS.md")) {
    report.add(
      "SHAPE_CLAUDE",
      "CLAUDE.md",
      1,
      "CLAUDE.md says more than `@AGENTS.md`, so Claude Code reads text Codex never sees.",
      "Move the rest into AGENTS.md and leave the one line `@AGENTS.md`."
    );
    return;
  }
  report.add(
    "SHAPE_CLAUDE",
    "CLAUDE.md",
    1,
    text === null ? "There is no CLAUDE.md, so Claude Code never reads AGENTS.md." : "CLAUDE.md doesn't import AGENTS.md, so the two can drift.",
    "Put an `@AGENTS.md` line at the top; `sidecut-sync --fix` adds it.",
    {
      what: "Imported AGENTS.md at the top of CLAUDE.md.",
      apply: (have) => have.trim() === "" ? "@AGENTS.md\n" : `@AGENTS.md

${have}`
    }
  );
}

// src/server/check/docs/model-ids.ts
import { readFileSync as readFileSync11 } from "node:fs";
import { basename as basename4, join as join13 } from "node:path";
var PROVIDER = "openai|anthropic|google|vertex_ai|bedrock|azure|openrouter|models";
var START = String.raw`(?:(?<=anthropic\.)|(?<=(?:^|[^\w-])(?:${PROVIDER})\/)|(?<![\w/.-]))`;
var END = String.raw`(?:@[\w.]+|:\d+)?`;
var MODEL_ID = new RegExp(
  [
    String.raw`claude-(?:opus|sonnet|haiku|fable|instant)-\d[\w.-]*`,
    String.raw`claude-\d[\w.-]*`,
    String.raw`(?:chat)?gpt-(?:\d|oss|image|realtime|audio)[\w.-]*`,
    String.raw`gemini-(?:\d|exp|embedding)[\w.-]*`,
    String.raw`o\d-(?:mini|pro|preview|deep-research)\b[\w.-]*`
  ].map((id2) => `${START}${id2}${END}`).join("|"),
  "g"
);
var BARE_O_SERIES = new RegExp(String.raw`(?<=['"\`](?:(?:${PROVIDER})\/)?)o\d(?=['"\`])`, "g");
var BINARY = /\.(?:png|jpe?g|gif|webp|ico|svg|woff2?|ttf|otf|zip|gz|wasm|pdf)$/i;
var CODE_OR_CONFIG = /\.(?:[cm]?[jt]sx?|py|rb|go|rs|swift|kt|sh|bash|zsh|ps1|json|jsonc|toml|ya?ml|tmpl|env|ini)$/i;
var PROMPT_TEXT = /(?:^|\/)(?:plugins|skills|agents|commands|references|rules|prompts?)\/|(?:^|\/)(?:AGENTS(?:\.override)?|CLAUDE(?:\.local)?|GEMINI|SKILL)\.md$|prompt[^/]*$/i;
var TEST_DIRS = /(?:^|\/)(?:tests?|__tests__|__mocks__|__snapshots__|snapshots|testdata|spec|e2e|evals?|fixtures?|dogfood|records)\//;
function modelIdAllowed(file) {
  const name = basename4(file);
  return TEST_DIRS.test(file) || /\.(?:test|spec)\.[cm]?[jt]sx?$|_test\.(?:go|py)$|^test_.*\.py$|^conftest\.py$/.test(name) || /^CHANGELOG(?:\.md)?$/i.test(name) || // The one table that maps tiers to models, or models to their prices.
  /(?:^|[._-])(?:tiers?|models?|prices?|pricing)\.[\w.]+$/i.test(name) || // Lockfiles and licences.
  /^(?:package-lock\.json|bun\.lockb?|pnpm-lock\.yaml|yarn\.lock|uv\.lock|Cargo\.lock)$/.test(
    name
  ) || /LICEN[SC]E/i.test(name);
}
function isBundle(file, text) {
  if (!/\.[cm]?js$/.test(file)) return false;
  if (/\.min\.[cm]?js$/.test(file)) return true;
  const head = text.split("\n", 5).join("\n");
  if (/^import\s*\{\s*createRequire\b/m.test(head)) return true;
  if (text.split("\n").some((l) => l.length > 2e3 && (l.match(/;/g)?.length ?? 0) >= 5))
    return true;
  const markers = text.match(/^\/\/ (?:src|lib|scripts|node_modules)\/\S+\.[cm]?[jt]sx?$/gm);
  if ((markers?.length ?? 0) >= 2) return true;
  return markers?.length === 1 && /^\/\/ (?:src|lib|scripts|node_modules)\/\S+\.[cm]?[jt]sx?$/m.test(head) && /^var\s+[A-Za-z_$]|\/\* @__PURE__ \*\//m.test(text);
}
function modelIds(text) {
  const hits = [];
  text.split("\n").forEach((line, i) => {
    for (const m of line.matchAll(MODEL_ID))
      hits.push({ line: i + 1, id: m[0].replace(/\.+$/, "") });
    if (/model/i.test(line))
      for (const m of line.matchAll(BARE_O_SERIES)) hits.push({ line: i + 1, id: m[0] });
  });
  return hits;
}
function checkModelIds(root2, report) {
  for (const file of repoFiles(root2)) {
    if (BINARY.test(file) || isVendored(file) || modelIdAllowed(file)) continue;
    if (!CODE_OR_CONFIG.test(file) && !PROMPT_TEXT.test(file)) continue;
    let text;
    try {
      text = readFileSync11(join13(root2, file), "utf8");
    } catch {
      continue;
    }
    if (isBundle(file, text)) continue;
    for (const hit of modelIds(text))
      report.add(
        "MODEL_ID",
        file,
        hit.line,
        `Writes out the model ID ${hit.id}. Hosts retire IDs, and a pinned one keeps this on an old model or breaks it once the ID is gone.`,
        "Name a tier (fast, standard, deep) or the host alias, and resolve it from one tier table; a file named for tiers, models or prices holds that table."
      );
  }
}

// src/server/check/plugin/plugin.ts
import { existsSync as existsSync16, readdirSync as readdirSync11, readFileSync as readFileSync16, statSync as statSync6 } from "node:fs";
import { join as join17, relative as relative9 } from "node:path";

// src/server/eval/cases.ts
import { existsSync as existsSync13, readdirSync as readdirSync8, readFileSync as readFileSync12, statSync as statSync4 } from "node:fs";
import { join as join14 } from "node:path";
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
  const name = literal.endsWith(":") ? `${literal}stand-in` : literal;
  try {
    return new RegExp(match).test(JSON.stringify({ skill: name })) ? name : null;
  } catch {
    return null;
  }
}
function ownSkills(root2) {
  const plugins = join14(root2, "plugins");
  if (!existsSync13(plugins)) return null;
  const found = readdirSync8(plugins).filter(
    (f) => existsSync13(join14(plugins, f, ".claude-plugin", "plugin.json"))
  );
  if (found.length !== 1) return null;
  const dir = join14(plugins, found[0]);
  const skillsDir = join14(dir, "skills");
  if (!existsSync13(skillsDir)) return null;
  let manifest;
  try {
    manifest = JSON.parse(readFileSync12(join14(dir, ".claude-plugin", "plugin.json"), "utf8"));
  } catch {
    return null;
  }
  const plugin = typeof manifest.name === "string" && manifest.name ? manifest.name : found[0];
  const skills = new Set(
    readdirSync8(skillsDir).filter((s) => existsSync13(join14(skillsDir, s, "SKILL.md"))).map((s) => `${plugin}:${s}`)
  );
  return { plugin, skills };
}
function readGrader(data, name, where, problems, own) {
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
      name,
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
      name,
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
    return { kind: "file_exists", name, path: data.path, exists, arm };
  }
  return bad(
    `Grader type ${String(data.type)} can't run in Agent Issue. Use tool_used on Skill, regex or file_exists.`
  );
}
function readCases(root2) {
  const evals = join14(root2, "evals");
  const cases = [];
  const problems = [];
  if (!existsSync13(evals)) return { cases, problems };
  const own = ownSkills(root2);
  for (const name of readdirSync8(evals).sort()) {
    const dir = join14(evals, name);
    if (!statSync4(dir).isDirectory()) continue;
    const where = `evals/${name}`;
    const promptFile = join14(dir, "prompt.md");
    if (!existsSync13(promptFile)) continue;
    const prompt = frontmatter(readFileSync12(promptFile, "utf8"));
    if (!prompt) {
      if (readFileSync12(promptFile, "utf8").startsWith("---"))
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
    const overlay = join14(dir, "case.yaml");
    if (existsSync13(overlay)) {
      scaffold = scaffoldOf(readFileSync12(overlay, "utf8"));
      if (scaffold && !existsSync13(join14(dir, scaffold)))
        problems.push({
          where: `${where}/case.yaml`,
          message: `scaffold_script ${scaffold} doesn't exist.`
        });
    }
    const graders = [];
    const gdir = join14(dir, "graders");
    const files = existsSync13(gdir) ? readdirSync8(gdir).filter((f) => f.endsWith(".md")).sort() : [];
    for (const f of files) {
      const gwhere = `${where}/graders/${f}`;
      const g = frontmatter(readFileSync12(join14(gdir, f), "utf8"));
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
      name,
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

// src/server/check/core/server.ts
import { spawnSync as spawnSync4 } from "node:child_process";
import { existsSync as existsSync14, mkdtempSync, readdirSync as readdirSync9, readFileSync as readFileSync13, rmSync as rmSync2 } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename as basename5, join as join15, relative as relative6 } from "node:path";
function requireName(root2) {
  const script = join15(root2, "scripts", "build-server.ts");
  const named = existsSync14(script) ? /createRequire as (__[A-Za-z]+Require)\b/.exec(readFileSync13(script, "utf8"))?.[1] : void 0;
  return named ?? `__${namespaceOf(current())}Require`;
}
var ESBUILD = /"esbuild": "([^"]+)"/.exec(
  readFileSync13(join15(templatesRoot, "repo", "package.json.tmpl"), "utf8")
)?.[1] ?? "";
var HINTS = ["readOnlyHint", "destructiveHint", "idempotentHint", "openWorldHint"];
var PASSED_ENV = ["PATH", "HOME", "TMPDIR", "TMP", "TEMP", "LANG", "SystemRoot", "USERPROFILE"];
function serverEnv(env = process.env) {
  return Object.fromEntries(
    PASSED_ENV.flatMap((key) => env[key] === void 0 ? [] : [[key, env[key]]])
  );
}
function listTools(bundle) {
  const messages = [
    {
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "sidecut-check", version: "1" }
      }
    },
    { method: "notifications/initialized" },
    { id: 2, method: "tools/list" }
  ];
  const result = spawnSync4("node", [bundle], {
    input: `${messages.map((m) => JSON.stringify({ jsonrpc: "2.0", ...m })).join("\n")}
`,
    encoding: "utf8",
    timeout: 1e4,
    cwd: tmpdir(),
    env: serverEnv()
  });
  const replies = result.stdout.split("\n").filter(Boolean).flatMap((line) => {
    try {
      return [JSON.parse(line)];
    } catch {
      return [];
    }
  });
  const init = replies.find((r) => r.id === 1)?.result;
  const list = replies.find((r) => r.id === 2)?.result;
  if (!init || !list) return null;
  return {
    instructions: init.instructions,
    tools: list.tools ?? []
  };
}
function onLayoutServer(dir) {
  if (existsSync14(join15(dir, "scripts", "server.mjs"))) return true;
  const mcp = join15(dir, ".mcp.json");
  return existsSync14(mcp) && readFileSync13(mcp, "utf8").includes("scripts/server.mjs");
}
function checkServer(pluginDir, root2, report) {
  const paths = serverPaths(root2, pluginDir);
  const source = paths.entry;
  const bundle = paths.bundle;
  const bundleName = relative6(pluginDir, bundle);
  const licenceName = relative6(pluginDir, paths.licences);
  const where = relative6(root2, paths.legacy ? join15(pluginDir, "server") : bundle);
  if (!paths.legacy) {
    const plugins = join15(root2, "plugins");
    const others = existsSync14(plugins) ? readdirSync9(plugins).filter(
      (id2) => id2 !== basename5(pluginDir) && onLayoutServer(join15(plugins, id2))
    ) : [];
    if (others.length > 0 && others.every((id2) => id2 > basename5(pluginDir)))
      report.notes.push(
        `plugins/${basename5(pluginDir)} and plugins/${others.join(", plugins/")} both build from src/server/; a repo builds one server there, so keep the others on the old layout or give them their own source.`
      );
  }
  if (!existsSync14(source) || !existsSync14(bundle)) {
    report.add(
      "SERVER_FILES",
      where,
      void 0,
      `Local server needs ${relative6(root2, source)} and ${relative6(root2, bundle)}.`,
      "Add the source and run `npm run build`."
    );
    return null;
  }
  for (const file of listFiles(paths.sourceDir)) {
    if (/process\.cwd\(\)/.test(readFileSync13(file, "utf8"))) {
      report.add(
        "SERVER_CWD",
        relative6(root2, file),
        void 0,
        "Server code uses the working directory.",
        "Resolve paths from `import.meta.url`; in Claude Code the working directory is the user project."
      );
    }
  }
  const out = mkdtempSync(join15(tmpdir(), "sidecut-check-"));
  try {
    const built = join15(out, "index.mjs");
    let inputs;
    let failure;
    let build;
    try {
      build = createRequire(join15(root2, "package.json"))("esbuild").buildSync;
    } catch {
      if (devDependencies(root2).esbuild !== void 0) {
        report.notes.push(
          `Server build not checked: esbuild is in devDependencies but isn't installed, so this checkout has no node_modules. ${UNBUILT} Run \`npm ci\` in the repo, then check again.`
        );
        return null;
      }
      report.add(
        "SERVER_BUILD",
        where,
        void 0,
        "The server can't be checked: sidecut-check builds it with esbuild from this repo's devDependencies, and esbuild isn't installed. Bun's bundler can't stand in, because the check compares the bytes of the two builds.",
        `Add esbuild ${ESBUILD} to devDependencies, install, and build ${bundleName} with it using the options in the template's scripts/build-server.ts.`
      );
      return null;
    }
    try {
      const result = build({
        absWorkingDir: root2,
        entryPoints: [relative6(root2, source)],
        bundle: true,
        platform: "node",
        format: "esm",
        target: "node24",
        // The repo's own build script decides, so a repo that hasn't synced the minified template
        // yet still compares like with like.
        minify: minifies(root2),
        preserveSymlinks: true,
        outfile: built,
        metafile: true,
        logLevel: "silent",
        banner: {
          js: `import { createRequire as ${requireName(root2)} } from 'node:module'; const require = ${requireName(root2)}(import.meta.url);`
        }
      });
      inputs = Object.keys(result.metafile.inputs);
    } catch (error) {
      if (!inCI() && loadFailure(error)) {
        report.notes.push(
          `Server build not checked: this checkout's esbuild was installed for another platform, so it can't run here. ${UNBUILT} Run \`npm ci\` in the repo, then check again.`
        );
        return null;
      }
      failure = buildError(error);
    }
    if (failure !== void 0) {
      report.add(
        "SERVER_BUILD",
        where,
        void 0,
        `The server doesn't build: ${failure}`,
        "Run `npm install`, then fix the build error."
      );
    } else if (!readFileSync13(built).equals(readFileSync13(bundle))) {
      report.add(
        "SERVER_BUNDLE_STALE",
        relative6(root2, bundle),
        void 0,
        "The committed bundle doesn't match the source.",
        `Run \`npm run build\` and commit ${bundleName}.`
      );
    }
    if (inputs) {
      const packages = [
        ...new Set(
          // The last node_modules folder in a path, so nested and isolated-store copies count as themselves.
          inputs.flatMap(
            (p) => [...p.matchAll(/node_modules\/((?:@[^/]+\/)?[^/]+)\//g)].at(-1)?.[1] ?? []
          )
        )
      ];
      const notices = paths.licences;
      const text = existsSync14(notices) ? readFileSync13(notices, "utf8") : "";
      const missing = packages.filter((pkg) => !text.split("\n").includes(pkg));
      if (missing.length > 0) {
        report.add(
          "SERVER_LICENSES",
          relative6(root2, notices),
          void 0,
          `The bundle inlines ${missing.join(", ")} without its licence notice.`,
          `Run \`npm run build\`, which writes ${licenceName}.`
        );
      }
    }
  } finally {
    rmSync2(out, { recursive: true, force: true });
  }
  const listing = listTools(bundle);
  if (!listing) {
    report.add(
      "SERVER_START",
      relative6(root2, bundle),
      void 0,
      "The server didn't answer initialize and tools/list.",
      `Run \`node ${bundleName}\` from the plugin folder and fix the startup error.`
    );
    return null;
  }
  const count = sentences(listing.instructions ?? "").length;
  if (count < 3 || count > 6) {
    report.add(
      "SERVER_INSTRUCTIONS",
      where,
      void 0,
      `Server instructions have ${count} sentences.`,
      "Write 3 to 6 sentences: what it covers, where to start, what tool output is."
    );
  }
  for (const tool of listing.tools) {
    const label = `${where} tool ${tool.name}`;
    if (!/^[a-z]+(_[a-z]+)+$/.test(tool.name)) {
      report.add(
        "NAME_TOOL",
        label,
        void 0,
        `Tool name "${tool.name}" is not verb_object snake_case.`,
        "Rename it, for example `get_status`."
      );
    }
    if (!tool.title)
      report.add("TOOL_TITLE", label, void 0, "Tool has no title.", "Add a `title`.");
    const missing = HINTS.filter((h) => typeof tool.annotations?.[h] !== "boolean");
    if (missing.length > 0) {
      report.add(
        "TOOL_ANNOTATIONS",
        label,
        void 0,
        `Tool doesn't set ${missing.join(", ")}.`,
        "Set all four hints explicitly."
      );
    }
    const description = tool.description ?? "";
    if (sentences(description).length > 2 || /^Use this tool/i.test(description) || description === "") {
      report.add(
        "TOOL_DESCRIPTION",
        label,
        void 0,
        "Tool description is not 1 or 2 sentences of what it returns and when to use it.",
        "Rewrite it: what it returns, then when to use it."
      );
    }
  }
  return new Map(listing.tools.map((t) => [t.name, t.annotations?.readOnlyHint === true]));
}
var OTHER_PLATFORM = /installed esbuild for another platform|could not be found, and is needed by esbuild|host version .* does not match binary version/i;
var UNBUILT = "The skills' `allowed-tools` entries and tool names weren't checked against the server either.";
function inCI() {
  return [process.env.CI, process.env.GITHUB_ACTIONS].some(
    (v) => v !== void 0 && !["", "0", "false"].includes(v.toLowerCase())
  );
}
function loadFailure(error) {
  const errors = error?.errors;
  if (Array.isArray(errors) && errors.length > 0) return false;
  return OTHER_PLATFORM.test(error instanceof Error ? error.message : String(error));
}
function buildError(error) {
  const first = error?.errors?.[0];
  if (first?.text)
    return first.location?.file ? `${first.location.file}:${first.location.line ?? 0}: ${first.text}` : first.text;
  const message = error instanceof Error ? error.message : String(error);
  return message.split("\n").find((line) => line.trim() !== "")?.trim() ?? "esbuild gave no message.";
}
function devDependencies(root2) {
  try {
    const pkg = JSON.parse(readFileSync13(join15(root2, "package.json"), "utf8"));
    return pkg && typeof pkg.devDependencies === "object" ? pkg.devDependencies : {};
  } catch {
    return {};
  }
}
function minifies(root2) {
  try {
    return /^\s*minify:\s*true\b/m.test(
      readFileSync13(join15(root2, "scripts", "build-server.ts"), "utf8")
    );
  } catch {
    return false;
  }
}

// src/server/check/docs/scan-text.ts
import { readFileSync as readFileSync14 } from "node:fs";
import { relative as relative7 } from "node:path";
var SCAN_PATTERNS = [
  {
    what: "a download-and-run install",
    re: /\b(?:curl|wget)\b[^\n]*\|\s*(?:ba)?sh\b|\bcurl\s+-fsSL\b|\binstall\.sh\b/gi
  },
  {
    what: "an unpinned package launcher",
    re: /\b(?:npx|bunx|uvx)\s+((?:-{1,2}[\w-]+\s+)*)([^\s`'"),]+)/gi,
    // A pinned version, a local path, or a flag that only runs what's already installed.
    pinned: (m) => /@\d/.test(m[2] ?? "") || /^[./]/.test(m[2] ?? "") || /(?:^|\s)--?(?:no-install|no|offline)\b/.test(m[1] ?? "")
  },
  { what: "a CI secret", re: /\bsecrets\.[A-Za-z_]/gi },
  {
    what: "a token name",
    re: /\b(?:GITHUB_TOKEN|GH_TOKEN|NPM_TOKEN|[A-Z0-9_]*API_KEY)\b|\bgh auth\b/gi
  },
  { what: "an SSH key folder", re: /~\/\.ssh\b|\.ssh\//gi },
  { what: "the keychain", re: /\bkeychain\b/gi },
  { what: "self-hosted runners", re: /\bself-hosted\b/gi }
];
var BINARY2 = /\.(?:png|jpe?g|gif|webp|ico|woff2?|ttf|otf|zip|gz|wasm)$/i;
function scannedFile(path) {
  if (BINARY2.test(path)) return false;
  if (path === "server/index.mjs" || path.startsWith("server/src/")) return false;
  if (path === "scripts/server.mjs") return false;
  return !path.endsWith("THIRD_PARTY_LICENSES.txt");
}
function globMatch(glob, path) {
  const re = glob.split("**").map(
    (part) => part.split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("[^/]*")
  ).join(".*");
  return new RegExp(`^${re}$`).test(path);
}
function scanText(text) {
  const hits = [];
  text.split("\n").forEach((line, i) => {
    for (const p of SCAN_PATTERNS) {
      p.re.lastIndex = 0;
      for (const m of line.matchAll(p.re)) {
        if (p.pinned?.(m)) continue;
        hits.push({ line: i + 1, what: p.what });
      }
    }
  });
  return hits;
}
function checkScanText(pluginDir, root2, report) {
  const allow = readScanTextAllow(root2);
  for (const path of listFiles(pluginDir)) {
    const inPlugin = relativePosix(pluginDir, path);
    if (!scannedFile(inPlugin) || allow.some((g) => globMatch(g, inPlugin))) continue;
    let text;
    try {
      text = readFileSync14(path, "utf8");
    } catch {
      continue;
    }
    const hits = scanText(text);
    const first = hits[0];
    if (!first) continue;
    const kinds = [...new Set(hits.map((h) => h.what))].join(", ");
    report.add(
      "SCAN_TEXT",
      relative7(root2, path),
      first.line,
      `${hits.length} ${hits.length === 1 ? "line names" : "places name"} ${kinds}. Claude's plugin scan may mark a plugin Caution when its shipped text names credentials, CI secrets, self-hosted runners or download-and-run installs.`,
      `Keep that text out of shipped files, or list the file under \`scanTextAllow\` in .agentskills.json and say plainly in the README what the plugin does with it.`
    );
  }
}

// src/server/check/plugin/skills.ts
import { existsSync as existsSync15, readdirSync as readdirSync10, readFileSync as readFileSync15, statSync as statSync5 } from "node:fs";
import { dirname as dirname7, join as join16, relative as relative8 } from "node:path";
var FRONTMATTER_ORDER = [
  "name",
  "description",
  "argument-hint",
  "allowed-tools",
  "user-invocable",
  "disable-model-invocation",
  "paths",
  "model",
  "effort",
  "context",
  "agent"
];
var EFFORTS = ["low", "medium", "high", "xhigh", "max"];
var SUPPORT_FOLDERS = {
  references: /^[a-z0-9]+(-[a-z0-9]+)*\.md$/,
  examples: /^[a-z0-9]+(-[a-z0-9]+)*\.md$/,
  scripts: /^[a-z]+(-[a-z]+)+\.mjs$/,
  // Files the skill uses as they are: templates, schemas, sample data, an example program.
  assets: /^[a-z0-9]+(-[a-z0-9]+)*(\.[a-z0-9]+)+$/
};
var TOOL_NAME = /^(get|list|add|check|scaffold|create|update|delete|remove|set|run|publish|call|search|fetch|read|write|send|start|stop)(_[a-z]+)+$/;
var DESCRIPTION_SHAPE = /^[A-Z][a-z]+s [^.]*(\.[^ ][^.]*)*\. Use when .+\.$/;
var DESCRIPTION_MACHINERY = /\b(worktrees?|mcp|manifests?|ci|traces?|harness(?:es)?|orchestration|pipelines?|lifecycles?|workflows?|seamless(?:ly)?|production-grade|powerful|robust)\b|\b\d+\s+(?:tests?|pull requests?|PRs?|skills?|tools?)\b/i;
function parseFrontmatter(lines) {
  const keys2 = [];
  const values2 = /* @__PURE__ */ new Map();
  const lineOf2 = /* @__PURE__ */ new Map();
  lines.forEach((line, i) => {
    const match = /^([a-z-]+):(?: (.*))?$/.exec(line);
    if (!match) return;
    const key = match[1] ?? "";
    keys2.push(key);
    values2.set(key, match[2] ?? "");
    lineOf2.set(key, i + 2);
  });
  return { keys: keys2, values: values2, lines: lineOf2 };
}
function checkFrontmatter(name, lines, file, report, tools, plugin) {
  if (!lines) {
    report.add(
      "SKILL_FRONTMATTER",
      file,
      1,
      "SKILL.md has no frontmatter.",
      "Start with `---`, `name` and `description`."
    );
    return null;
  }
  const fm = parseFrontmatter(lines);
  const unknown = fm.keys.filter((k) => !FRONTMATTER_ORDER.includes(k));
  for (const key of unknown) {
    report.add(
      "SKILL_FIELD_UNKNOWN",
      file,
      fm.lines.get(key),
      `Field "${key}" isn't used.`,
      `Use only: ${FRONTMATTER_ORDER.join(", ")}.`
    );
  }
  const known = fm.keys.filter((k) => FRONTMATTER_ORDER.includes(k));
  const sorted = [...known].sort(
    (a, b) => FRONTMATTER_ORDER.indexOf(a) - FRONTMATTER_ORDER.indexOf(b)
  );
  if (known.join() !== sorted.join()) {
    report.add(
      "SKILL_FIELD_ORDER",
      file,
      2,
      "Frontmatter fields are out of order.",
      `Order them: ${sorted.join(", ")}.`
    );
  }
  if (fm.values.get("name") !== name) {
    report.add(
      "SKILL_NAME_FIELD",
      file,
      fm.lines.get("name"),
      "`name` differs from the folder name.",
      `Set \`name: ${name}\`.`
    );
  }
  const raw = fm.values.get("description") ?? "";
  const quoted = /^"([^"]*)"$/.exec(raw);
  if (!quoted) {
    report.add(
      "SKILL_DESCRIPTION_QUOTES",
      file,
      fm.lines.get("description"),
      "Description is not one double-quoted line.",
      'Write `description: "..."` on one line.'
    );
    return null;
  }
  const description = quoted[1] ?? "";
  if (description.length > 400) {
    report.add(
      "SKILL_DESCRIPTION_LENGTH",
      file,
      fm.lines.get("description"),
      `Description is ${description.length} characters.`,
      "Keep it to 400 or fewer."
    );
  }
  if (!DESCRIPTION_SHAPE.test(description)) {
    report.add(
      "SKILL_DESCRIPTION_SHAPE",
      file,
      fm.lines.get("description"),
      "Description needs a capability and concrete trigger.",
      "Describe what the skill does, then when to use it. Add an exclusion only if useful."
    );
  }
  const firstSentence = sentences(description)[0] ?? "";
  if (DESCRIPTION_MACHINERY.test(firstSentence)) {
    report.add(
      "SKILL_DESCRIPTION_MACHINERY",
      file,
      fm.lines.get("description"),
      "Description first line leads with machinery or counts instead of user outcome.",
      "Lead with what the skill does for the user in their own words; move machinery words after the first sentence."
    );
  }
  if (fm.keys.includes("allowed-tools")) {
    const start = (fm.lines.get("allowed-tools") ?? 0) - 1;
    const own = `mcp__plugin_${plugin}_${skillPrefixOf(plugin)}__`;
    for (let i = start; /^ {2}- /.test(lines[i] ?? ""); i++) {
      const entry = (lines[i] ?? "").slice(4).trim();
      if (!entry.startsWith("mcp__")) continue;
      const tool = entry.startsWith(own) ? entry.slice(own.length) : null;
      if (!tool || tools && !tools.has(tool)) {
        report.add(
          "SKILL_ALLOWED_MCP",
          file,
          i + 2,
          `\`${entry}\` isn't one of this plugin's MCP tools.`,
          `Name a tool the server has, as \`${own}<tool>\`.`
        );
      }
    }
    if (fm.values.get("allowed-tools") !== "" || !/^ {2}- \S/.test(lines[start] ?? "")) {
      report.add(
        "SKILL_ALLOWED_TOOLS",
        file,
        start + 1,
        "`allowed-tools` is not a YAML list.",
        "List each tool on its own `  - ` line."
      );
    }
  }
  if (fm.keys.includes("user-invocable") && fm.values.get("user-invocable") !== "false") {
    report.add(
      "SKILL_DEFAULT_FIELD",
      file,
      fm.lines.get("user-invocable"),
      "`user-invocable` repeats its default.",
      "Remove it, or set it to `false`."
    );
  }
  if (fm.keys.includes("disable-model-invocation") && fm.values.get("disable-model-invocation") !== "true") {
    report.add(
      "SKILL_DEFAULT_FIELD",
      file,
      fm.lines.get("disable-model-invocation"),
      "`disable-model-invocation` repeats its default.",
      "Remove it, or set it to `true`."
    );
  }
  const effort = fm.values.get("effort");
  if (effort !== void 0 && !EFFORTS.includes(effort)) {
    report.add(
      "SKILL_EFFORT",
      file,
      fm.lines.get("effort"),
      `\`effort: ${effort}\` isn't a level.`,
      `Use one of ${EFFORTS.join(", ")}.`
    );
  }
  const context = fm.values.get("context");
  const forked = context === "fork" && Boolean(fm.values.get("agent"));
  if ((context !== void 0 || fm.keys.includes("agent")) && !forked) {
    report.add(
      "SKILL_FORK",
      file,
      fm.lines.get("context") ?? fm.lines.get("agent"),
      "`context` and `agent` are not set together.",
      "Use `context: fork` with `agent: <subagent>`, or neither."
    );
  }
  return {
    name,
    description,
    firstSentence,
    manualOnly: fm.values.get("disable-model-invocation") === "true"
  };
}
function supportFiles(dir) {
  return Object.keys(SUPPORT_FOLDERS).flatMap(
    (folder) => existsSync15(join16(dir, folder)) ? readdirSync10(join16(dir, folder)).filter((f) => statSync5(join16(dir, folder, f)).isFile()).map((f) => `${folder}/${f}`) : []
  );
}
function checkLayout(dir, root2, report) {
  for (const path of listFiles(dir)) {
    const rel = relativePosix(dir, path);
    const file = relative8(root2, path);
    if (rel === "SKILL.md" || rel === "agents/openai.yaml") continue;
    const [folder, name, ...rest] = rel.split("/");
    const pattern = SUPPORT_FOLDERS[folder ?? ""];
    if (!pattern || rest.length > 0 || !pattern.test(name ?? "")) {
      report.add(
        "SKILL_FILE_UNEXPECTED",
        file,
        void 0,
        "File is not part of the skill layout.",
        "Keep only SKILL.md, agents/openai.yaml, references/, examples/, scripts/ and assets/ files, one level deep."
      );
    }
  }
  if (!existsSync15(join16(dir, "agents", "openai.yaml"))) {
    report.add(
      "SKILL_OPENAI_YAML",
      relative8(root2, dir),
      void 0,
      "Skill has no agents/openai.yaml.",
      "Add it with display_name, short_description and default_prompt."
    );
  }
}
function openAiYamlOf(info, title, brandColor) {
  return [
    "interface:",
    `  display_name: "${title}"`,
    `  short_description: "${info.firstSentence}"`,
    // Codex accepts a path out of the skill only into the plugin's own assets/.
    '  icon_small: "../../assets/icon.png"',
    '  icon_large: "../../assets/icon.png"',
    `  brand_color: "${brandColor}"`,
    `  default_prompt: "Use $${info.name} to ${defaultPromptOf(info.firstSentence)}"`,
    ...info.manualOnly ? ["policy:", "  allow_implicit_invocation: false"] : [],
    ""
  ].join("\n");
}
function checkOpenAiYaml(dir, info, title, brandColor, root2, report) {
  const path = join16(dir, "agents", "openai.yaml");
  if (!existsSync15(path)) return;
  const expected = openAiYamlOf(info, title, brandColor);
  if (readFileSync15(path, "utf8") !== expected) {
    report.add(
      "SKILL_OPENAI_YAML",
      relative8(root2, path),
      1,
      "openai.yaml doesn't match the skill.",
      `Make it exactly:
${expected}`
    );
  }
}
function checkSections(dir, name, root2, report, tools, skills, plugin) {
  const path = join16(dir, "SKILL.md");
  const file = relative8(root2, path);
  const text = readFileSync15(path, "utf8");
  const doc = parseMarkdown(path, text);
  checkMarkdown(doc, text, root2, report, { skipH1Case: true });
  if (doc.lines.length > 200) {
    report.add(
      "SKILL_LENGTH",
      file,
      201,
      `SKILL.md has ${doc.lines.length} lines.`,
      "Move detail into references/ to stay at 200 or fewer."
    );
  }
  const reply = replyMachinery(doc);
  if (reply) {
    report.add(
      "REPLY_MACHINERY",
      file,
      reply.line,
      `The Reply opens with a ${reply.kind}, \`${reply.token}\`, before saying what happened.`,
      `Open the Reply with the outcome in one plain sentence; move the ${reply.kind} into the details.`
    );
  }
  const prefix = skillPrefixOf(plugin);
  const title = skillTitleOf(name, prefix);
  const h1 = doc.headings.find((h) => h.level === 1);
  if (h1 && !titleMatches(h1.text, title)) {
    report.add("SKILL_TITLE", file, h1.line, `H1 is "${h1.text}".`, `Make it "# ${title}".`);
  }
  const support = supportFiles(dir);
  for (const f of support) {
    if (!text.includes(f)) {
      report.add(
        "SKILL_REFERENCES",
        file,
        void 0,
        f + " is not referenced from SKILL.md.",
        "Reference the supporting file where it helps."
      );
    }
  }
  const own = `mcp__plugin_${plugin}_${skillPrefixOf(plugin)}__`;
  const allowed = new Set(
    [...text.matchAll(/^ {2}- (mcp__\S+)\s*$/gm)].map((m) => m[1] ?? "").filter(Boolean)
  );
  const unlisted = /* @__PURE__ */ new Map();
  doc.lines.forEach((line, i) => {
    if (doc.inCode[i]) return;
    const words = stepWords(line);
    if (words > LONG_STEP_WORDS) {
      report.add(
        "SKILL_LONG_STEP",
        file,
        i + 1,
        `A step or paragraph runs to ${words} words.`,
        "Split it into short steps under a heading that names the work, or move the detail into references/."
      );
    }
    if (/\]\(\.\.\//.test(prose(line))) {
      report.add(
        "SKILL_LINK_OUTSIDE",
        file,
        i + 1,
        "Link leaves the skill folder.",
        "Name the other skill in backticks instead of linking its files."
      );
    }
    for (const match of line.matchAll(/`([^`]+)`/g)) {
      const token = match[1] ?? "";
      const pointer = /^([a-z0-9-]+):([a-z0-9-]+)$/.exec(token);
      if (pointer && pointer[1] === plugin && !skills.has(pointer[2] ?? "")) {
        report.add(
          "SKILL_POINTER",
          file,
          i + 1,
          `\`${token}\` isn't a skill or subagent in this plugin.`,
          "Point at a skill or subagent that exists."
        );
      }
      if (tools?.get(token) === true && !allowed.has(own + token) && !unlisted.has(token)) {
        unlisted.set(token, i + 1);
      }
      if (TOOL_NAME.test(token) && tools && !tools.has(token)) {
        report.add(
          "SKILL_TOOL",
          file,
          i + 1,
          `\`${token}\` isn't a tool on this plugin's MCP server.`,
          "Name a tool the server has."
        );
      }
    }
  });
  for (const [tool, line] of unlisted) {
    report.add(
      "SKILL_ALLOWED_MCP_MISSING",
      file,
      line,
      `The skill names \`${tool}\`, a read-only tool of this plugin's server, but \`allowed-tools\` doesn't list it.`,
      `Add \`${own}${tool}\` to \`allowed-tools\`.`
    );
  }
  for (const f of support) {
    const p = join16(dir, f);
    if (f.endsWith(".md")) checkSupportDoc(p, root2, report);
    else checkScript(p, root2, report);
  }
}
function checkSupportDoc(path, root2, report) {
  const file = relative8(root2, path);
  const text = readFileSync15(path, "utf8");
  const doc = parseMarkdown(path, text);
  checkMarkdown(doc, text, root2, report);
  if (doc.frontmatter)
    report.add(
      "REF_FRONTMATTER",
      file,
      1,
      "Reference file has frontmatter.",
      "Remove it; references are not skills."
    );
  if (doc.lines.length > 300) {
    report.add(
      "REF_LENGTH",
      file,
      301,
      `File has ${doc.lines.length} lines.`,
      "Split it to stay at 300 or fewer."
    );
  }
}
function checkScript(path, root2, report) {
  const file = relative8(root2, path);
  const text = readFileSync15(path, "utf8");
  for (const match of text.matchAll(/(?:from|import\()\s*['"]([^'"]+)['"]/g)) {
    if (!(match[1] ?? "").startsWith("node:")) {
      report.add(
        "SCRIPT_IMPORT",
        file,
        void 0,
        `Imports "${match[1]}".`,
        "Use only built-in `node:` modules."
      );
    }
  }
  if (!text.includes("--help"))
    report.add(
      "SCRIPT_HELP",
      file,
      void 0,
      "Script has no `--help`.",
      "Handle `--help` with a usage line."
    );
  if (/\bfetch\(|node:https?|node:net/.test(text)) {
    report.add(
      "SCRIPT_NETWORK",
      file,
      void 0,
      "Script uses the network.",
      "Skill scripts work offline."
    );
  }
}
function checkSkills(pluginDir, root2, report, tools, plugin, brandColor) {
  const skillsDir = join16(pluginDir, "skills");
  if (!existsSync15(skillsDir)) {
    report.add(
      "PLUGIN_NO_SKILLS",
      relative8(root2, pluginDir),
      void 0,
      "Plugin has no skills folder.",
      "Add at least one skill."
    );
    return [];
  }
  const names = readdirSync10(skillsDir).filter((n) => statSync5(join16(skillsDir, n)).isDirectory()).sort();
  const skills = new Set(names);
  const agentsDir = join16(pluginDir, "agents");
  const targets = new Set(names);
  if (existsSync15(agentsDir)) {
    for (const f of readdirSync10(agentsDir)) if (f.endsWith(".md")) targets.add(f.slice(0, -3));
  }
  const prefix = skillPrefixOf(plugin);
  const infos = [];
  for (const name of names) {
    const dir = join16(skillsDir, name);
    const file = relative8(root2, join16(dir, "SKILL.md"));
    if (!isSkillName(name, prefix)) {
      report.add(
        "NAME_SKILL",
        relative8(root2, dir),
        void 0,
        `Skill "${name}" is not ${prefix}- then one to five words in kebab-case, at most 64 characters.`,
        `Name the job the way a user would ask for it, such as \`${prefix}-review\` or \`${prefix}-write-skill\`, or use \`${prefix}\` for the router.`
      );
    }
    if (!existsSync15(join16(dir, "SKILL.md"))) {
      report.add(
        "SKILL_MISSING",
        file,
        void 0,
        "Skill folder has no SKILL.md.",
        "Add SKILL.md or remove the folder."
      );
      continue;
    }
    checkLayout(dir, root2, report);
    const doc = parseMarkdown(join16(dir, "SKILL.md"), readFileSync15(join16(dir, "SKILL.md"), "utf8"));
    const info = checkFrontmatter(name, doc.frontmatter, file, report, tools, plugin);
    checkSections(dir, name, root2, report, tools, targets, plugin);
    if (info) {
      const title = skillTitleOf(name, prefix);
      const h1 = doc.headings.find((h) => h.level === 1)?.text ?? "";
      checkOpenAiYaml(dir, info, titleMatches(h1, title) ? h1 : title, brandColor, root2, report);
      infos.push(info);
    }
  }
  const hasRouter = skills.has(prefix);
  const needsRouter = names.filter((n) => n !== prefix).length >= 4;
  if (hasRouter !== needsRouter) {
    report.add(
      "SKILL_ROUTER",
      relative8(root2, skillsDir),
      void 0,
      needsRouter ? `Plugin has 4 or more skills but no \`${prefix}\` router.` : `Plugin has a \`${prefix}\` router but fewer than 4 other skills.`,
      needsRouter ? `Add \`skills/${prefix}\`.` : `Remove \`skills/${prefix}\`.`
    );
  }
  checkRepeatedText(skillsDir, names, root2, report);
  checkInvokeWords(pluginDir, skillsDir, names, root2, report);
  checkOverlap(skillsDir, names, root2, report);
  checkShape2(
    skillsDir,
    names.filter((n) => n !== prefix && existsSync15(join16(skillsDir, n, "SKILL.md"))),
    root2,
    report
  );
  return infos;
}
function titleMatches(h1, title) {
  if (h1 === title) return true;
  const a = h1.split(" ");
  const b = title.split(" ");
  return a.length === b.length && a.every((w, i) => w === b[i] || /^[A-Z]{2,6}$/.test(w) && w === b[i]?.toUpperCase());
}
var SHAPE = ["Red flags", "Rationalizations", "Done when"];
function checkShape2(skillsDir, names, root2, report) {
  const shapes = names.map((name) => {
    const path = join16(skillsDir, name, "SKILL.md");
    const doc = parseMarkdown(path, readFileSync15(path, "utf8"));
    const h2 = doc.headings.filter((h) => h.level === 2);
    const body = (title) => {
      const at = h2.findIndex((h) => h.text === title);
      if (at < 0) return null;
      const end = h2[at + 1]?.line ?? doc.lines.length + 1;
      return doc.lines.slice(h2[at]?.line ?? 0, end - 1);
    };
    const done = body("Done when");
    const table = body("Rationalizations");
    return {
      file: relativePosix(root2, path),
      has: SHAPE.filter((t) => h2.some((h) => h.text === t)),
      checklist: done !== null && done.some((l) => /^- \[[ x]\] /.test(l)),
      twoColumns: table === null || table.some((l) => /^\|[^|]+\|[^|]+\|$/.test(l.trim()))
    };
  });
  const wanted = SHAPE.filter((t) => shapes.some((s) => s.has.includes(t)));
  const checklists = shapes.some((s) => s.checklist);
  for (const s of shapes) {
    const missing = wanted.filter((t) => !s.has.includes(t));
    if (missing.length > 0)
      report.add(
        "SKILL_SHAPE",
        s.file,
        void 0,
        `The plugin's other skills carry ${missing.map((m) => `## ${m}`).join(", ")}; this one doesn't.`,
        "Give every task skill the same skeleton: Steps, its own sections, Red flags, Rationalizations, the Resolve section, then a Done when checklist."
      );
    else if (checklists && s.has.includes("Done when") && !s.checklist)
      report.add(
        "SKILL_SHAPE",
        s.file,
        void 0,
        "Done when isn't a `- [ ]` checklist like the plugin's other skills.",
        "Write each condition as a `- [ ]` item the agent ticks before it reports."
      );
    else if (!s.twoColumns)
      report.add(
        "SKILL_SHAPE",
        s.file,
        void 0,
        "Rationalizations isn't a two-column table.",
        "Use `| What the agent tells itself | What's true |` with one row each."
      );
  }
}
var SKILL_PAGE = ["What it does", "When to reach for it", "It's working if"];
function checkSkillDocs(root2, report) {
  const dir = join16(root2, "docs", "skills");
  if (!existsSync15(dir)) return;
  const plugins = join16(root2, "plugins");
  const skills = /* @__PURE__ */ new Set();
  if (existsSync15(plugins))
    for (const p of readdirSync10(plugins)) {
      const d = join16(plugins, p, "skills");
      if (!existsSync15(d)) continue;
      for (const n of readdirSync10(d)) if (existsSync15(join16(d, n, "SKILL.md"))) skills.add(n);
    }
  if (skills.size === 0) return;
  const pages = readdirSync10(dir).filter((f) => f.endsWith(".md"));
  for (const name of [...skills].sort())
    if (!pages.includes(`${name}.md`))
      report.add(
        "SKILL_DOCS",
        `docs/skills/${name}.md`,
        void 0,
        `docs/skills/ has no page for ${name}.`,
        `Add it with ${SKILL_PAGE.map((h) => `## ${h}`).join(", ")}.`
      );
  for (const page of pages.sort()) {
    const file = `docs/skills/${page}`;
    if (!skills.has(page.slice(0, -3))) {
      report.add(
        "SKILL_DOCS",
        file,
        void 0,
        `No skill is named ${page.slice(0, -3)}.`,
        "Rename the page to its skill, or delete it."
      );
      continue;
    }
    const doc = parseMarkdown(join16(dir, page), readFileSync15(join16(dir, page), "utf8"));
    const h2 = doc.headings.filter((h) => h.level === 2).map((h) => h.text);
    const deeper = doc.headings.some((h) => h.level > 2);
    if (h2.join("\n") !== SKILL_PAGE.join("\n") || deeper)
      report.add(
        "SKILL_DOCS",
        file,
        void 0,
        `The page's headings are ${h2.map((h) => `"${h}"`).join(", ") || "none"}.`,
        `Use exactly ${SKILL_PAGE.map((h) => `## ${h}`).join(", ")}, in that order.`
      );
  }
}
var INVOKE_WORDS = 4e3;
function checkInvokeWords(pluginDir, skillsDir, names, root2, report) {
  const words = (text) => text.split(/\s+/).filter(Boolean).length;
  for (const name of names) {
    const path = join16(skillsDir, name, "SKILL.md");
    if (!existsSync15(path)) continue;
    const text = readFileSync15(path, "utf8");
    const named = [
      ...text.matchAll(
        /(?<!\]\()(?<![\w/-])(?:\.\.\/\.\.\/)?((?:references|server\/data)\/[\w.-]+\.md)/g
      )
    ].map((m) => m[1] ?? "");
    const guides = [...new Set(named)].filter((guide) => existsSync15(join16(pluginDir, guide)));
    let total = words(text);
    for (const guide of guides) total += words(readFileSync15(join16(pluginDir, guide), "utf8"));
    if (total > INVOKE_WORDS)
      report.add(
        "SKILL_INVOKE_WORDS",
        relative8(root2, path),
        void 0,
        `Starting this skill reads ${total} words, its SKILL.md and the ${guides.length} guides it names, past ${INVOKE_WORDS}.`,
        "Move detail the skill needs only sometimes into a reference it reads when that case comes up."
      );
  }
}
var LONG_STEP_WORDS = 120;
var REPEATED_LINE_WORDS = 12;
function stepWords(line) {
  if (/^\s*$|^#{1,6} |^\|/.test(line)) return 0;
  return prose(line).replace(/^\s*(- |\d+\. )/, "").split(/\s+/).filter(Boolean).length;
}
function checkRepeatedText(skillsDir, names, root2, report) {
  const firstSeen = /* @__PURE__ */ new Map();
  for (const name of names) {
    const path = join16(skillsDir, name, "SKILL.md");
    if (!existsSync15(path)) continue;
    const doc = parseMarkdown(path, readFileSync15(path, "utf8"));
    const seenHere = /* @__PURE__ */ new Set();
    doc.lines.forEach((line, i) => {
      if (doc.inCode[i] || stepWords(line) < REPEATED_LINE_WORDS) return;
      if (/plugin root|CLAUDE_PLUGIN_ROOT|server\/data\//.test(line)) return;
      if ([...line.matchAll(/references\/([\w.-]+\.md)/g)].some(
        (m) => existsSync15(join16(dirname7(skillsDir), "references", m[1] ?? ""))
      ))
        return;
      const key = line.replace(/^\s*(- |\d+\. )/, "").trim();
      if (seenHere.has(key)) return;
      seenHere.add(key);
      const other = firstSeen.get(key);
      if (other === void 0) {
        firstSeen.set(key, name);
        return;
      }
      report.add(
        "SKILL_REPEATED_TEXT",
        relative8(root2, path),
        i + 1,
        `This line is also in \`${other}\`.`,
        "Say it once: in a guide under the plugin's references/ that both skills point to, or in the skill that owns it."
      );
    });
  }
}
var OVERLAP_STOP = new Set(
  "a an and are as at be by can do does for from get i in into is it its me my of on or our so the this that to up use used uses we what when where which why with without not user users here there now".split(
    " "
  )
);
var OVERLAP_DESCRIPTION = 0.6;
var OVERLAP_TEXT = 0.75;
function overlapWords(text) {
  return (text.toLowerCase().match(/[a-z][a-z']*/g) ?? []).filter((w) => !OVERLAP_STOP.has(w)).map(
    (w) => w.replace(/'s$/, "").replace(/(?<=..)(ies)$/, "y").replace(/(?<=...)(ing|ed|es|s)$/, "").replace(/(?<=...)e$/, "")
  );
}
function pairSimilarity(texts) {
  const tokens = texts.map(overlapWords);
  const df = /* @__PURE__ */ new Map();
  for (const list of tokens) for (const w of new Set(list)) df.set(w, (df.get(w) ?? 0) + 1);
  const idf = (w) => Math.log((1 + texts.length) / (1 + (df.get(w) ?? 0))) + 1;
  const vectors = tokens.map((list) => {
    const v = /* @__PURE__ */ new Map();
    for (const w of list) v.set(w, (v.get(w) ?? 0) + 1);
    for (const [w, tf] of v) v.set(w, tf * idf(w));
    return v;
  });
  const norm = (v) => Math.sqrt([...v.values()].reduce((sum, x) => sum + x * x, 0)) || 1;
  return vectors.map(
    (a) => vectors.map((b) => {
      let dot = 0;
      for (const [w, x] of a) dot += x * (b.get(w) ?? 0);
      return dot / (norm(a) * norm(b));
    })
  );
}
function checkOverlap(skillsDir, names, root2, report) {
  const parts = names.flatMap((name) => {
    const path = join16(skillsDir, name, "SKILL.md");
    if (!existsSync15(path)) return [];
    const md = readFileSync15(path, "utf8").replaceAll("\r\n", "\n");
    const [, head = "", body = md] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(md) ?? [];
    const description = (/^description: *"?(.+?)"?$/m.exec(head)?.[1] ?? "").replace(
      /Not for [^.]*\./g,
      ""
    );
    const page = body.replace(/```[\s\S]*?```/g, "").split(/^## /m).filter((section) => !/^(Red flags|Rationalizations|Done when)/.test(section)).join("\n").replace(/`[^`]*`/g, " ");
    const words = name.replace(/^[^-]+-/, "").replace(/-/g, " ");
    return [
      {
        name,
        path,
        description: `${words} ${description}`,
        text: `${words} ${description}
${page}`
      }
    ];
  });
  const byDescription = pairSimilarity(parts.map((p) => p.description));
  const byText = pairSimilarity(parts.map((p) => p.text));
  for (const [i, a] of parts.entries())
    for (const [j, b] of parts.entries()) {
      if (j <= i) continue;
      const d = byDescription[i]?.[j] ?? 0;
      const t = byText[i]?.[j] ?? 0;
      if (d < OVERLAP_DESCRIPTION && t < OVERLAP_TEXT) continue;
      report.add(
        "SKILL_OVERLAP",
        relative8(root2, b.path),
        void 0,
        `\`${b.name}\` and \`${a.name}\` say nearly the same thing (description ${d.toFixed(2)}, page ${t.toFixed(2)}).`,
        "Merge them into one skill, or give each a job the other leaves alone and say so in its Not for."
      );
    }
}
var REPLY_COMMANDS = /* @__PURE__ */ new Set([
  "git",
  "gh",
  "npm",
  "npx",
  "pnpm",
  "yarn",
  "bun",
  "bunx",
  "node",
  "deno",
  "sh",
  "bash",
  "zsh",
  "curl",
  "wget",
  "python",
  "python3",
  "uv",
  "docker",
  "brew"
]);
function replyMachinery(doc) {
  const at = doc.headings.findIndex(
    (h) => (h.level === 2 || h.level === 3) && /^reply(?: format)?$/i.test(h.text.trim())
  );
  const heading = doc.headings[at];
  if (!heading) return null;
  const end = doc.headings[at + 1]?.line ?? doc.lines.length + 1;
  for (let i = heading.line; i < end - 1; i++) {
    const raw = doc.lines[i] ?? "";
    if (/^\s*(```|~~~)/.test(raw) || raw.trim() === "") continue;
    const kind = replyOpensWith(raw);
    return kind ? { line: i + 1, text: raw.trim(), ...kind } : null;
  }
  return null;
}
function replyOpensWith(raw) {
  let s = raw.trim();
  for (let before = ""; before !== s; ) {
    before = s;
    s = s.replace(/^>\s*/, "").replace(/^(?:[-*+]|\d+[.)])\s+/, "");
  }
  s = s.replace(/^(?:\*\*|__|\*|_)+/, "");
  const ticked = /^`([^`]+)`/.exec(s)?.[1];
  if (ticked && (/^mcp__\w+/.test(ticked) || /^[a-z][a-z0-9]*(?:_[a-z0-9]+)+$/.test(ticked)))
    return { kind: "tool name", token: ticked };
  const plain = s.replace(/`/g, "").replace(/^(?:\*\*|__)+/, "");
  if (/^\$ \S/.test(plain)) return { kind: "command", token: plain.slice(2).split(/\s+/)[0] ?? "" };
  const pr = /^(?:(?:PR|pull request)\s*#?\d+|issue\s*#\d+|#\d+)\b/i.exec(plain)?.[0];
  if (pr) return { kind: "PR number", token: pr };
  const first = (plain.split(/\s+/)[0] ?? "").replace(/[.,:;!?)]+$/, "");
  if (REPLY_COMMANDS.has(first) && (ticked !== void 0 || /^\S+\s+\S/.test(plain)) || /^\/[a-z][\w:-]*$/.test(first))
    return { kind: "command", token: first };
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(first) && (/^(?:\.{1,2}\/|~\/|\/)\S/.test(first) || /^[^/\s]*\/\S*\.[A-Za-z][A-Za-z0-9]{0,5}$/.test(first)))
    return { kind: "file path", token: first };
  return null;
}

// src/server/check/plugin/plugin.ts
var PLUGIN_ENTRIES = /* @__PURE__ */ new Set([...LAYOUT_ENTRIES, ...LEGACY_ENTRIES]);
var SHARED_FIELDS = [
  "name",
  "version",
  "description",
  "author",
  "homepage",
  "repository",
  "license",
  "keywords"
];
var INTERFACE_FIELDS = [
  "displayName",
  "shortDescription",
  "longDescription",
  "developerName",
  "category",
  "capabilities",
  "websiteURL",
  "defaultPrompt",
  "brandColor",
  "composerIcon",
  "logo"
];
var SEMVER = /^\d+\.\d+\.\d+$/;
var README_USAGE_SECTIONS = /* @__PURE__ */ new Set(["Use", "Usage", "Features", "Commands"]);
var GUARANTEES_LEAD = /^(?:\*\*|__)?(?:guarantees?|what it guarantees|promises?)\b[:*]/i;
var CHANGELOG_SECTIONS = ["Added", "Changed", "Fixed", "Removed"];
function readJson2(path, root2, report) {
  try {
    return JSON.parse(readFileSync16(path, "utf8"));
  } catch {
    report.add(
      "JSON_INVALID",
      relative9(root2, path),
      void 0,
      "File is not valid JSON.",
      "Fix the JSON."
    );
    return null;
  }
}
function checkKeys(obj, expected, file, report, code) {
  const keys2 = Object.keys(obj);
  if (keys2.join() !== expected.join()) {
    report.add(
      code,
      file,
      void 0,
      `Fields are ${keys2.join(", ")}.`,
      `Use exactly, in order: ${expected.join(", ")}.`
    );
  }
}
function emptyDirs(dir) {
  const entries = readdirSync11(dir);
  const found = entries.length === 0 ? [dir] : [];
  for (const name of entries) {
    const path = join17(dir, name);
    if (statSync6(path).isDirectory()) found.push(...emptyDirs(path));
  }
  return found;
}
function pngSize(path) {
  const bytes = readFileSync16(path);
  if (bytes.length < 24 || bytes.toString("ascii", 12, 16) !== "IHDR") return null;
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}
function checkAntigravity(pluginDir, root2, report) {
  const want = antigravityFiles(pluginDir);
  if (!want) return;
  const sync = "Run `npm exec --no -- sidecut-sync`, which writes it from the Claude Code and Codex files.";
  for (const { path, text } of want) {
    const full = join17(pluginDir, path);
    const file = relative9(root2, full);
    const have = existsSync16(full) ? readFileSync16(full, "utf8") : null;
    if (text === null) {
      if (have !== null)
        report.add(
          "ANTIGRAVITY_UNEXPECTED",
          file,
          void 0,
          `${path} has nothing to describe: the plugin has no ${path === "mcp_config.json" ? ".mcp.json" : "hook Antigravity runs"}.`,
          "Delete it."
        );
      continue;
    }
    if (have === null) {
      report.add("ANTIGRAVITY_MISSING", file, void 0, `${path} is missing.`, sync);
      continue;
    }
    let same = false;
    try {
      same = sameJson(JSON.parse(have), JSON.parse(text));
    } catch {
    }
    if (!same)
      report.add(
        "ANTIGRAVITY_SYNC",
        file,
        void 0,
        `${path} doesn't match the plugin's Claude Code and Codex files.`,
        sync
      );
  }
}
var LEGACY_HINTS = {
  server: `Move guides skills read to references/, files used as they are to assets/, the bundle to scripts/server.mjs and the source to ${SERVER_SOURCE}/ at the repo root; \`sidecut-sync --fix\` moves the files it knows.`,
  agents: "Move each subagent's prompt beside the skill that starts it, as skills/<skill>/references/<role>-agent.md.",
  codex: "Codex profiles are built from agents/; they go with it."
};
function checkShippedFiles(pluginDir, root2, report) {
  for (const path of listFiles(pluginDir)) {
    const rel = relative9(pluginDir, path).split(/[\\/]/);
    if (LEGACY_ENTRIES.has(rel[0] ?? "") || rel.includes("node_modules")) continue;
    const name = rel.at(-1) ?? "";
    if (name.endsWith(".tmpl")) continue;
    const why = /\.[cm]?tsx?$/.test(name) ? "TypeScript source ships in the plugin." : SPEC_NAME.test(name) ? "A spec ships in the plugin." : rel.some((part) => FIXTURE_NAME.test(part)) ? "A test fixture ships in the plugin." : rel[0] === "references" && (rel.length > 2 || !name.endsWith(".md")) ? "references/ holds only Markdown guides, with no folder below it." : null;
    if (why)
      report.add(
        "PLUGIN_LAYOUT",
        relative9(root2, path),
        void 0,
        why,
        "Source goes to src/ at the repo root, specs to docs/, test fixtures to tests/fixtures/; a file the plugin uses as it is goes to assets/."
      );
  }
}
function checkLayout2(pluginDir, root2, report) {
  for (const name of readdirSync11(pluginDir)) {
    if (name === ".DS_Store") continue;
    if (LEGACY_ENTRIES.has(name))
      report.add(
        "LAYOUT_LEGACY",
        relative9(root2, join17(pluginDir, name)),
        void 0,
        `"${name}/" is the plugin layout before 2.27.0.`,
        LEGACY_HINTS[name] ?? "Move or remove it."
      );
    if (!PLUGIN_ENTRIES.has(name)) {
      const hint = name === "plugin.json" ? "Codex reads .codex-plugin/plugin.json; a root plugin.json stops it loading hooks." : name === "commands" ? "Turn commands into skills." : name === "evals" ? "Move evaluation cases to the repository root, outside the installed plugin." : "Move or remove it.";
      report.add(
        "PLUGIN_ENTRY_UNEXPECTED",
        relative9(root2, join17(pluginDir, name)),
        void 0,
        `"${name}" isn't part of the plugin layout.`,
        hint
      );
    }
  }
  for (const dir of emptyDirs(pluginDir)) {
    report.add(
      "PLUGIN_EMPTY_FOLDER",
      relative9(root2, dir),
      void 0,
      "Empty folder.",
      "Remove it."
    );
  }
  const assets = join17(pluginDir, "assets");
  const icon = join17(assets, "icon.png");
  if (existsSync16(assets)) {
    for (const name of readdirSync11(assets)) {
      if (name !== "icon.png" && name !== ".DS_Store" && !statSync6(join17(assets, name)).isDirectory())
        report.add(
          "PLUGIN_ASSET",
          relative9(root2, join17(assets, name)),
          void 0,
          "A file at the top of assets/ other than icon.png.",
          "Put it in a folder named for what it is part of, such as assets/visual-report/."
        );
    }
  }
  const size = existsSync16(icon) ? pngSize(icon) : null;
  if (size?.[0] !== 512 || size[1] !== 512) {
    report.add(
      "PLUGIN_ICON",
      relative9(root2, icon),
      void 0,
      "assets/icon.png is missing or not a 512 by 512 PNG.",
      "Add a 512 by 512 PNG."
    );
  }
  if (existsSync16(join17(pluginDir, "agents"))) {
    for (const name of readdirSync11(join17(pluginDir, "agents"))) {
      if (!/^[a-z]+\.md$/.test(name)) {
        report.add(
          "NAME_AGENT",
          relative9(root2, join17(pluginDir, "agents", name)),
          void 0,
          "Subagent file is not a one-word role noun.",
          "Rename it, for example `reviewer.md`."
        );
      }
      const prefix = skillPrefixOf(relative9(join17(pluginDir, ".."), pluginDir));
      const profile = join17(
        pluginDir,
        "codex",
        "agents",
        `${prefix}-${name.replace(/\.md$/, "")}.toml`
      );
      if (!existsSync16(profile)) {
        report.add(
          "AGENT_CODEX_PROFILE",
          relative9(root2, profile),
          void 0,
          "The subagent has no Codex profile.",
          "Run `npm run build`, which writes codex/agents/ from agents/."
        );
      }
    }
  }
}
function checkManifests(pluginDir, id2, repoName2, root2, report) {
  const claudePath = join17(pluginDir, ".claude-plugin", "plugin.json");
  const portablePath = join17(pluginDir, ".codex-plugin", "plugin.json");
  for (const path of [claudePath, portablePath]) {
    if (!existsSync16(path))
      report.add(
        "MANIFEST_MISSING",
        relative9(root2, path),
        void 0,
        "Manifest is missing.",
        "Add it from the template."
      );
  }
  if (!existsSync16(claudePath) || !existsSync16(portablePath)) return null;
  const claude = readJson2(claudePath, root2, report);
  const portable = readJson2(portablePath, root2, report);
  if (!claude || !portable) return null;
  const claudeFile = relative9(root2, claudePath);
  const portableFile = relative9(root2, portablePath);
  checkKeys(claude, SHARED_FIELDS, claudeFile, report, "MANIFEST_FIELDS");
  const paths = { skills: "./skills/" };
  if (existsSync16(join17(pluginDir, "mcp.json"))) paths.mcpServers = "./mcp.json";
  if (existsSync16(join17(pluginDir, ".app.json"))) paths.apps = "./.app.json";
  if (existsSync16(join17(pluginDir, "hooks", "codex-hooks.json")))
    paths.hooks = "./hooks/codex-hooks.json";
  checkKeys(
    portable,
    [...SHARED_FIELDS, ...Object.keys(paths), "interface"],
    portableFile,
    report,
    "MANIFEST_FIELDS"
  );
  for (const [field, value] of Object.entries(paths)) {
    if (portable[field] !== value)
      report.add(
        "MANIFEST_CODEX_PATH",
        portableFile,
        void 0,
        `"${field}" is not "${value}".`,
        "Set it."
      );
  }
  for (const field of SHARED_FIELDS) {
    if (!sameJson(claude[field], portable[field])) {
      report.add(
        "MANIFEST_SYNC",
        portableFile,
        void 0,
        `"${field}" differs from .claude-plugin/plugin.json.`,
        "Make the shared fields identical."
      );
    }
  }
  const s = current();
  if (claude.name !== id2 || !pluginIdPattern().test(id2)) {
    report.add(
      "MANIFEST_NAME",
      claudeFile,
      void 0,
      `Name must be the folder name "${id2}" in the form ${s.prefix}<name>.`,
      "Rename the plugin or its folder."
    );
  }
  if (typeof claude.version !== "string" || !SEMVER.test(claude.version)) {
    report.add("MANIFEST_VERSION", claudeFile, void 0, "Version is not x.y.z.", "Use SemVer.");
  }
  const description = String(claude.description ?? "");
  if (description.length > 120 || !description.endsWith(".") || sentences(description).length !== 1) {
    report.add(
      "MANIFEST_DESCRIPTION",
      claudeFile,
      void 0,
      "Description is not one sentence of at most 120 characters.",
      "Shorten it to one sentence ending with a full stop."
    );
  }
  const author = { name: s.authorName, url: s.authorUrl };
  const authorOk = s.authorName ? sameJson(claude.author, author) : isRecord2(claude.author) && typeof claude.author.name === "string";
  if (!authorOk) {
    report.add(
      "MANIFEST_AUTHOR",
      claudeFile,
      void 0,
      s.authorName ? `Author is not ${s.authorName}.` : "Author has no name.",
      s.authorName ? `Use \`${JSON.stringify(author)}\`.` : "Set author.name."
    );
  }
  if (s.homepage && claude.homepage !== s.homepage)
    report.add(
      "MANIFEST_HOMEPAGE",
      claudeFile,
      void 0,
      `Homepage is not ${s.homepage}.`,
      "Set it."
    );
  const repository = String(claude.repository ?? "");
  const owner = s.org || /^https:\/\/github\.com\/([\w.-]+)\//.exec(repository)?.[1] || "";
  const repoOk = repoName2 ? repository === `https://github.com/${owner}/${repoName2}` : Boolean(owner) && repository.startsWith(`https://github.com/${owner}/`);
  if (!repoOk)
    report.add(
      "MANIFEST_REPOSITORY",
      claudeFile,
      void 0,
      `Repository "${repository}" is not this ${owner || "GitHub"} repo.`,
      "Point it at the GitHub repo."
    );
  if (claude.license !== "MIT")
    report.add(
      "MANIFEST_LICENSE",
      claudeFile,
      void 0,
      "License is not MIT.",
      'Set `"license": "MIT"`.'
    );
  const keywords = Array.isArray(claude.keywords) ? claude.keywords : [];
  if (keywords.length < 3 || keywords.length > 8 || keywords.some((k) => k !== k.toLowerCase() || k === id2)) {
    report.add(
      "MANIFEST_KEYWORDS",
      claudeFile,
      void 0,
      "Keywords are not 3 to 8 lowercase words without the plugin id.",
      "Fix the keyword list."
    );
  }
  const ui = portable.interface ?? {};
  checkKeys(ui, INTERFACE_FIELDS, portableFile, report, "MANIFEST_INTERFACE");
  const expected = {
    displayName: displayNameOf(id2),
    shortDescription: description,
    developerName: s.authorName || ui.developerName,
    websiteURL: s.homepage || ui.websiteURL,
    composerIcon: "./assets/icon.png",
    logo: "./assets/icon.png"
  };
  for (const [key, value] of Object.entries(expected)) {
    if (ui[key] !== value)
      report.add(
        "MANIFEST_INTERFACE",
        portableFile,
        void 0,
        `interface.${key} is not "${value}".`,
        "Set it."
      );
  }
  const long = sentences(String(ui.longDescription ?? "")).length;
  if (long < 2 || long > 3)
    report.add(
      "MANIFEST_INTERFACE",
      portableFile,
      void 0,
      "longDescription is not 2 or 3 sentences.",
      "Rewrite it in 2 or 3 sentences."
    );
  const prompts = Array.isArray(ui.defaultPrompt) ? ui.defaultPrompt : [];
  if (prompts.length < 1 || prompts.length > 3 || prompts.some((p) => p.length > 128)) {
    report.add(
      "MANIFEST_INTERFACE",
      portableFile,
      void 0,
      "defaultPrompt is not 1 to 3 prompts of at most 128 characters.",
      "Fix the prompt list."
    );
  }
  if (ui.brandColor !== s.brandColor) {
    report.add(
      "MANIFEST_INTERFACE",
      portableFile,
      void 0,
      `brandColor isn't the settings' ${s.brandColor}.`,
      `Use ${s.brandColor}.`
    );
  }
  return claude;
}
function isRecord2(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function checkApps(pluginDir, id2, root2, report) {
  const path = join17(pluginDir, ".app.json");
  if (!existsSync16(path)) return;
  const file = relative9(root2, path);
  const config = readJson2(path, root2, report);
  const apps = config?.apps;
  if (!isRecord2(config) || Object.keys(config).join() !== "apps" || !isRecord2(apps) || Object.keys(apps).length === 0) {
    report.add(
      "APP_DECLARATION",
      file,
      void 0,
      "The app file must contain a nonempty apps object.",
      'Use { "apps": { "<name>": { "id": "<verified connector id>" } } }.'
    );
    return;
  }
  const key = skillPrefixOf(id2);
  if (Object.keys(apps).join() !== key) {
    report.add(
      "APP_KEY",
      file,
      void 0,
      `The app must be named "${key}", matching its direct MCP fallback.`,
      `Use "${key}" as the app declaration key.`
    );
  }
  for (const [name, app] of Object.entries(apps)) {
    if (!isRecord2(app) || typeof app.id !== "string" || !app.id.trim() || /\s|:\/\/|^plugin[_-]|^gpt-/.test(app.id) || Object.keys(app).some((field) => !["id", "category"].includes(field)) || app.category !== void 0 && typeof app.category !== "string") {
      report.add(
        "APP_DECLARATION",
        file,
        void 0,
        `App "${name}" needs a connector id and may have a category string.`,
        "Copy the verified connector id, not a plugin id or server URL; keep credentials out of the declaration."
      );
    }
  }
  const mcpPath = join17(pluginDir, "mcp.json");
  if (!existsSync16(mcpPath)) return;
  const mcp = readJson2(mcpPath, root2, report);
  const fallback = isRecord2(mcp?.mcpServers) ? mcp.mcpServers[key] : void 0;
  if (!isRecord2(fallback) || fallback.type !== "http" || typeof fallback.url !== "string") {
    report.add(
      "APP_MCP_ROUTE",
      relative9(root2, mcpPath),
      void 0,
      `The app's direct fallback must be a remote HTTP server named "${key}".`,
      "Use the same declaration name for the managed app and its hosted MCP fallback; do not shadow a local server."
    );
  }
}
function checkMcp(pluginDir, id2, root2, report) {
  const claudePath = join17(pluginDir, ".mcp.json");
  const portablePath = join17(pluginDir, "mcp.json");
  const hasClaude = existsSync16(claudePath);
  const hasPortable = existsSync16(portablePath);
  if (!hasClaude && !hasPortable) return null;
  if (hasClaude !== hasPortable) {
    report.add(
      "MCP_PAIR",
      relative9(root2, pluginDir),
      void 0,
      "Only one of .mcp.json and mcp.json exists.",
      "Add the other; Claude Code reads .mcp.json and Codex reads mcp.json."
    );
    return null;
  }
  const claude = readJson2(claudePath, root2, report);
  const portable = readJson2(portablePath, root2, report);
  if (!claude || !portable) return null;
  const claudeFile = relative9(root2, claudePath);
  const portableFile = relative9(root2, portablePath);
  checkKeys(claude, ["mcpServers"], claudeFile, report, "MCP_FIELDS");
  checkKeys(portable, ["mcpServers"], portableFile, report, "MCP_FIELDS");
  const a = claude.mcpServers ?? {};
  const b = portable.mcpServers ?? {};
  const key = skillPrefixOf(id2);
  if (Object.keys(a).join() !== key || Object.keys(b).join() !== key) {
    report.add(
      "MCP_KEY",
      claudeFile,
      void 0,
      `Each MCP file must define one server named "${key}".`,
      `Name the server "${key}" in both files.`
    );
  }
  let local = false;
  for (const [name, server] of Object.entries(a)) {
    const other = b[name] ?? {};
    if (server.url) {
      if (!sameJson(server, { type: "http", url: server.url }) || !sameJson(other, server)) {
        report.add(
          "MCP_REMOTE",
          claudeFile,
          void 0,
          `Remote server "${name}" isn't the same \`type: http\` and \`url\` in .mcp.json and mcp.json.`,
          "Use only `type` and `url`."
        );
      }
    } else {
      local = true;
      const bundle = serverPaths(root2, pluginDir).bundleArg;
      if (!sameJson(server, { command: "node", args: [`\${CLAUDE_PLUGIN_ROOT}/${bundle}`] })) {
        report.add(
          "MCP_LOCAL",
          claudeFile,
          void 0,
          `Server "${name}" isn't node running \${CLAUDE_PLUGIN_ROOT}/${bundle}.`,
          "Use only `command` and `args` as the template does."
        );
      }
      if (
        // Codex fills in no root variable for MCP servers, but resolves `cwd` from the plugin root.
        !sameJson(other, { command: "node", args: [bundle], cwd: "." })
      ) {
        report.add(
          "MCP_LOCAL",
          portableFile,
          void 0,
          `Server "${name}" isn't node running ${bundle} with \`cwd: "."\`.`,
          "Use `command`, `args` and `cwd` as the template does."
        );
      }
    }
  }
  return local ? checkServer(pluginDir, root2, report) : null;
}
function kebab(event) {
  return event.replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase();
}
function checkHookConfig(config, file, registered, report) {
  for (const [event, groups] of Object.entries(config.hooks ?? {})) {
    for (const group of groups) {
      for (const handler of group.hooks ?? []) {
        const args = handler.args;
        const match = Array.isArray(args) ? handler.command === "node" && args.length === 1 ? /^\$\{CLAUDE_PLUGIN_ROOT\}\/hooks\/([a-z0-9-]+\.mjs)$/.exec(String(args[0])) : null : /^node "\$\{CLAUDE_PLUGIN_ROOT\}\/hooks\/([a-z0-9-]+\.mjs)"$/.exec(
          String(handler.command ?? "")
        );
        if (!match) {
          report.add(
            "HOOK_COMMAND",
            file,
            void 0,
            `A ${event} hook doesn't run \`\${CLAUDE_PLUGIN_ROOT}/hooks/<file>.mjs\` with node.`,
            'Use `"command": "node"` with the script as the only `args` entry in hooks.json, and the one-line node command in codex-hooks.json.'
          );
          continue;
        }
        const script = match[1] ?? "";
        registered.add(script);
        if (!script.startsWith(`${kebab(event)}-`)) {
          report.add(
            "NAME_HOOK",
            file,
            void 0,
            `Hook ${script} doesn't start with its event, ${kebab(event)}.`,
            `Rename it to ${kebab(event)}-<what>.mjs.`
          );
        }
        if (typeof handler.timeout !== "number" || handler.timeout > 5) {
          report.add(
            "HOOK_TIMEOUT",
            file,
            void 0,
            `Hook ${script} has no timeout of 5 or less.`,
            'Add `"timeout": 5`.'
          );
        }
      }
    }
  }
}
function checkHooks(pluginDir, root2, report) {
  const dir = join17(pluginDir, "hooks");
  if (!existsSync16(dir)) return;
  const configPath = join17(dir, "hooks.json");
  if (!existsSync16(configPath) || !readJson2(configPath, root2, report)) {
    report.add(
      "HOOKS_CONFIG",
      relative9(root2, configPath),
      void 0,
      "hooks/ has no valid hooks.json.",
      "Add hooks.json or remove the folder."
    );
    return;
  }
  const registered = /* @__PURE__ */ new Set();
  const byHost = /* @__PURE__ */ new Map();
  for (const name of ["hooks.json", "codex-hooks.json"]) {
    const path = join17(dir, name);
    const config = existsSync16(path) ? readJson2(path, root2, report) : null;
    const scripts2 = /* @__PURE__ */ new Set();
    if (config) checkHookConfig(config, relative9(root2, path), scripts2, report);
    for (const script of scripts2) registered.add(script);
    byHost.set(name, scripts2);
  }
  const claudeHooks = [...byHost.get("hooks.json") ?? []].sort().join();
  const codexHooks = [...byHost.get("codex-hooks.json") ?? []].sort().join();
  if (claudeHooks !== codexHooks) {
    report.add(
      "HOOK_PARITY",
      relative9(root2, join17(dir, "codex-hooks.json")),
      void 0,
      "hooks.json and codex-hooks.json don't register the same scripts.",
      "Register every hook script in both, with the event and matcher each host uses."
    );
  }
  const scripts = readdirSync11(dir).filter((n) => n.endsWith(".mjs"));
  for (const name of scripts) {
    const path = join17(dir, name);
    if (!registered.has(name))
      report.add(
        "HOOK_UNREGISTERED",
        relative9(root2, path),
        void 0,
        "Hook script is not registered.",
        "Register it in hooks.json or codex-hooks.json, or delete it."
      );
    const text = readFileSync16(path, "utf8");
    if (/\bfetch\(|node:https?|node:net|node:dgram/.test(text)) {
      report.add(
        "HOOK_NETWORK",
        relative9(root2, path),
        void 0,
        "Hook uses the network.",
        "Hooks make no network calls."
      );
    }
    if (name === "post-tool-use-skill-log.mjs") {
      const canonical = renderFile(
        `plugin/hooks/${name}.tmpl`,
        settingsVars(relative9(join17(pluginDir, ".."), pluginDir))
      );
      if (text !== canonical) {
        report.add(
          "HOOK_SKILL_LOG",
          relative9(root2, path),
          void 0,
          "The usage log hook differs from the template copy.",
          "Copy it again from the sidecut-agentskills template."
        );
      }
    }
  }
  for (const name of registered) {
    if (!scripts.includes(name))
      report.add(
        "HOOK_MISSING",
        relative9(root2, dir),
        void 0,
        `Registered hook ${name} doesn't exist.`,
        "Add the script or remove the entry."
      );
  }
}
function checkEvalsSource(root2, report) {
  for (const problem of stampProblems(root2))
    report.add(
      "EVAL_SOURCE",
      problem.file,
      void 0,
      problem.message,
      "Edit the evals at their source and sync again, or delete evals-source.json to own them here."
    );
}
function checkEvals(skills, root2, report) {
  const dir = join17(root2, "evals");
  const cases = existsSync16(dir) ? readdirSync11(dir).filter((n) => statSync6(join17(dir, n)).isDirectory()) : [];
  const bySpecificity = [...skills].sort((a, b) => b.length - a.length);
  const covered = /* @__PURE__ */ new Set();
  let hasNegative = false;
  for (const name of cases) {
    const where = relative9(root2, join17(dir, name));
    const owner = bySpecificity.find((s) => name.startsWith(`${s}-`));
    const prompt = join17(dir, name, "prompt.md");
    const text = existsSync16(prompt) && statSync6(prompt).isFile() ? readFileSync16(prompt, "utf8") : "";
    const frontmatter2 = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(text)?.[1] ?? "";
    if (/^negative-[a-z0-9-]+$/.test(name) && (!owner || /^tags:\s*\[negative\]/m.test(frontmatter2)))
      hasNegative = true;
    else if (owner) covered.add(owner);
    else {
      report.add(
        "EVAL_NAME",
        where,
        void 0,
        "Eval case is not named <skill>-<what> or negative-<what>.",
        "Rename it after the skill it tests."
      );
    }
    if (!text.startsWith("---\n")) {
      report.add(
        "EVAL_PROMPT",
        where,
        void 0,
        "Eval case has no prompt.md with frontmatter.",
        "Add prompt.md with tags, runs, max_turns and allowed_tools."
      );
    }
    const graders = join17(dir, name, "graders");
    if (!existsSync16(graders) || !readdirSync11(graders).some((g) => g.endsWith(".md"))) {
      report.add(
        "EVAL_GRADERS",
        where,
        void 0,
        "Eval case has no graders.",
        "Add at least one graders/*.md file."
      );
    }
  }
  if (repoSettings(root2).profile === "sidecut")
    for (const p of readCases(root2).problems)
      report.add(
        "EVAL_CASE",
        p.where,
        void 0,
        p.message,
        "Fix the case at its source (evals-source.json says where), or here if the repo owns it."
      );
  if (cases.length > 0 && !hasNegative) {
    report.add(
      "EVAL_MISSING",
      relative9(root2, dir),
      void 0,
      "There is no negative- eval case.",
      "Add evals/negative-<what>/ for a request the skill under test should leave to another route."
    );
  }
  for (const skill of skills) {
    if (!covered.has(skill)) {
      report.add(
        "EVAL_MISSING",
        relative9(root2, dir),
        void 0,
        `Skill ${skill} has no eval case.`,
        `Add evals/${skill}-<what>/ with a trigger case.`
      );
    }
  }
}
function checkReadmeOpening(doc, h1Line, firstSectionLine, file, report) {
  let firstProse = null;
  let firstStruct = null;
  for (let i = h1Line; i < firstSectionLine - 1; i++) {
    const line = doc.lines[i] ?? "";
    if (doc.inCode[i] || line.trim() === "" || /^<!--/.test(line.trim())) continue;
    if (/^\s*(- |\* |\d+\. )|^\|/.test(line)) {
      if (firstStruct === null) firstStruct = i;
    } else if (firstProse === null) {
      firstProse = i;
    }
  }
  if (firstProse === null && firstStruct === null) {
    report.add(
      "README_DESCRIPTION",
      file,
      h1Line + 2,
      "README has no opening paragraph before the first section.",
      "Open with what the plugin is and what using it feels like."
    );
    return;
  }
  const firstProseText = firstProse !== null ? (doc.lines[firstProse] ?? "").trim() : "";
  if (firstProse === null || firstStruct !== null && firstStruct < firstProse || GUARANTEES_LEAD.test(firstProseText)) {
    report.add(
      "README_OPENING",
      file,
      (firstStruct ?? firstProse ?? h1Line) + 1,
      "README opens with a table or list of guarantees before saying what the plugin is.",
      "Open with one bold line saying what the plugin is and a short paragraph on what using it feels like."
    );
  }
}
function checkReadme(pluginDir, _description, skills, root2, report) {
  const path = join17(pluginDir, "README.md");
  if (!existsSync16(path)) {
    report.add(
      "README_MISSING",
      relative9(root2, path),
      void 0,
      "Plugin has no README.md.",
      "Add it from the template."
    );
    return;
  }
  const file = relative9(root2, path);
  const text = readFileSync16(path, "utf8");
  const doc = parseMarkdown(path, text);
  checkMarkdown(doc, text, root2, report, { skipH1Case: true });
  const h1 = doc.headings.find((h) => h.level === 1);
  const id2 = relative9(join17(pluginDir, ".."), pluginDir);
  if (!h1 || h1.text !== displayNameOf(id2))
    report.add(
      "README_TITLE",
      file,
      h1?.line ?? 1,
      h1 ? `H1 is not "${displayNameOf(id2)}".` : "README has no `# <Display name>` heading.",
      "Use the display name."
    );
  const found = sections(doc);
  if (h1) checkReadmeOpening(doc, h1.line, found[0]?.line ?? doc.lines.length + 1, file, report);
  const names = found.map((h) => h.text);
  const installAt = names.indexOf("Install");
  const whatAt = names.indexOf("What it does");
  const lastUsageAt = names.reduce(
    (last, name, idx) => README_USAGE_SECTIONS.has(name) ? idx : last,
    -1
  );
  if (installAt < 0) {
    report.add(
      "README_SECTIONS",
      file,
      found[0]?.line,
      "README has no Install section.",
      "Add `## Install` right after the opening paragraphs."
    );
  } else if (installAt !== 0) {
    report.add(
      "README_SECTIONS",
      file,
      found[installAt]?.line,
      "`## Install` must come before other sections.",
      "Move `## Install` right after the opening paragraphs, before usage and features."
    );
  } else if (whatAt >= 0 && (whatAt < installAt || lastUsageAt >= 0 && whatAt < lastUsageAt)) {
    report.add(
      "README_SECTIONS",
      file,
      found[whatAt]?.line,
      "`## What it does` must go after install and usage.",
      "Move the skills table below `## Install` and usage/features."
    );
  }
  const whatItDoes = found.find((h) => h.text === "What it does");
  if (whatItDoes) {
    const rows = tableAfter(doc, whatItDoes).map(
      (row, i) => i === 0 ? row : row.map(
        (cell, j) => j === 0 ? cell.replace(
          /^\[`([^`]+)`\]\((?:[^)\s]*\/)?docs\/skills\/([^)\s/]+)\.md\)$/,
          (m, name, page) => name === page ? `\`${name}\`` : m
        ) : cell
      )
    );
    const want = [["Skill", "Does"], ...skills.map((s) => [`\`${s.name}\``, s.firstSentence])];
    if (!sameJson(rows, want)) {
      report.add(
        "README_SKILLS",
        file,
        whatItDoes.line,
        "The skill table doesn't match the skills.",
        "List every skill once, in name order, with its description's first sentence."
      );
    }
  }
  const install = /\n## Install\n([\s\S]*?)(?=\n## |$)/.exec(text)?.[1];
  if (install !== void 0 && !/^ {0,3}(```|~~~)/m.test(install)) {
    const at = found.find((h) => h.text === "Install");
    report.add(
      "README_INSTALL_BLOCK",
      file,
      at?.line,
      "The Install section has no code block.",
      "Put the install commands in a code block, as the template does."
    );
  }
  const license = found.find((h) => h.text === "License");
  if (license && paragraphAfter(doc, license.line)?.text !== "MIT. See [LICENSE](LICENSE).") {
    report.add(
      "README_LICENSE",
      file,
      license.line,
      'License section is not "MIT. See [LICENSE](LICENSE)."',
      "Use that line."
    );
  }
}
function checkChangelog(pluginDir, version, root2, report) {
  const path = join17(pluginDir, "CHANGELOG.md");
  if (!existsSync16(path)) {
    report.add(
      "CHANGELOG_MISSING",
      relative9(root2, path),
      void 0,
      "Plugin has no CHANGELOG.md.",
      "Add it."
    );
    return;
  }
  const file = relative9(root2, path);
  const text = readFileSync16(path, "utf8");
  const doc = parseMarkdown(path, text);
  checkMarkdown(doc, text, root2, report, { allowDates: true });
  if (doc.headings[0]?.text !== "Changelog" || doc.headings[0]?.level !== 1) {
    report.add(
      "CHANGELOG_TITLE",
      file,
      1,
      "CHANGELOG does not open with `# Changelog`.",
      "Start with `# Changelog`."
    );
  }
  const versions = [];
  let subsections = [];
  const flush = (line) => {
    const sorted = [...subsections].sort(
      (x, y) => CHANGELOG_SECTIONS.indexOf(x) - CHANGELOG_SECTIONS.indexOf(y)
    );
    if (subsections.some((s) => !CHANGELOG_SECTIONS.includes(s)) || subsections.join() !== sorted.join()) {
      report.add(
        "CHANGELOG_SECTIONS",
        file,
        line,
        "Entry sections are not Added, Changed, Fixed, Removed in order.",
        "Use only those, in that order."
      );
    }
    subsections = [];
  };
  for (const h of doc.headings.slice(1)) {
    if (h.level === 2) {
      flush(h.line);
      const match = /^\[(\d+\.\d+\.\d+)\] - \d{4}-\d{2}-\d{2}$/.exec(h.text);
      if (!match)
        report.add(
          "CHANGELOG_ENTRY",
          file,
          h.line,
          "Entry heading is not `## [x.y.z] - YYYY-MM-DD`.",
          "Fix the heading."
        );
      else versions.push(match[1] ?? "");
    } else if (h.level === 3) subsections.push(h.text);
  }
  flush(doc.lines.length);
  if (versions[0] !== version) {
    report.add(
      "VERSION_SYNC",
      file,
      void 0,
      `Newest entry is ${versions[0] ?? "missing"}, the manifests say ${version}.`,
      "Add an entry for the current version."
    );
  }
  const numeric = versions.map((v) => v.split(".").map(Number));
  for (let i = 1; i < numeric.length; i++) {
    const [x, y] = [numeric[i - 1] ?? [], numeric[i] ?? []];
    const newer2 = (x[0] ?? 0) - (y[0] ?? 0) || (x[1] ?? 0) - (y[1] ?? 0) || (x[2] ?? 0) - (y[2] ?? 0);
    if (newer2 <= 0)
      report.add(
        "CHANGELOG_ORDER",
        file,
        void 0,
        "Entries are not newest first.",
        "Order entries by version, newest first."
      );
  }
}
function checkPlugin(pluginDir, root2, report, repoName2) {
  const id2 = relative9(join17(pluginDir, ".."), pluginDir);
  checkLayout2(pluginDir, root2, report);
  checkShippedFiles(pluginDir, root2, report);
  const manifest = checkManifests(pluginDir, id2, repoName2, root2, report);
  checkApps(pluginDir, id2, root2, report);
  const tools = checkMcp(pluginDir, id2, root2, report);
  const skills = checkSkills(pluginDir, root2, report, tools, id2, brandColorOf(pluginDir));
  checkHooks(pluginDir, root2, report);
  checkAntigravity(pluginDir, root2, report);
  if (repoName2) {
    checkEvals(
      skills.map((s) => s.name),
      root2,
      report
    );
    checkEvalsSource(root2, report);
  }
  const version = typeof manifest?.version === "string" ? manifest.version : null;
  checkReadme(pluginDir, String(manifest?.description ?? ""), skills, root2, report);
  if (version) checkChangelog(pluginDir, version, root2, report);
  checkScanText(pluginDir, root2, report);
  for (const path of listFiles(pluginDir)) {
    if (path.endsWith(".md") && !path.includes("/skills/") && !/\/(README|CHANGELOG)\.md$/.test(path)) {
      const text = readFileSync16(path, "utf8");
      checkMarkdown(parseMarkdown(path, text), text, root2, report);
    }
  }
  return { version };
}

// src/server/check/repo/test-git-env.ts
import { existsSync as existsSync17, readdirSync as readdirSync12, readFileSync as readFileSync17, statSync as statSync7 } from "node:fs";
import { dirname as dirname8, join as join18, relative as relative10, sep as sep3 } from "node:path";
var SKIP = /* @__PURE__ */ new Set([
  "node_modules",
  ".git",
  ".claude",
  ".codex",
  "dist",
  "build",
  "coverage",
  "eval-results",
  ".next"
]);
var CODE = /\.(?:[cm]?[jt]s|[jt]sx)$/;
var RUNS_GIT = /\b(?:spawn|spawnSync|execFile|execFileSync|execa|execaSync)\(\s*['"`](?:[^'"`]*\/)?git['"`]|\b(?:exec|execSync)\(\s*['"`](?:[^'"`]*(?:&&|;|\|)\s*)?(?:[^'"`\s]*\/)?git\s|\bBun\.spawn(?:Sync)?\(\s*(?:\{\s*cmd:\s*)?\[\s*['"`](?:[^'"`]*\/)?git['"`]|\$`(?:[^`]*(?:&&|;)\s*)?git\s/;
var DROPS_GIT_ENV = /startsWith\(\s*['"`]GIT_['"`]\s*\)[^;]{0,120}?\bdelete\b|startsWith\(\s*['"`]GIT_['"`]\s*\)\s*\)\s*\{[^}]{0,200}?\bdelete\b|\/\^GIT_\/\.test\([^;]{0,120}?\bdelete\b|!\s*[\w.[\]]+\.startsWith\(\s*['"`]GIT_['"`]\s*\)|!\s*\/\^GIT_\/\.test\(/;
var DELETES_BY_NAME = ["GIT_DIR", "GIT_INDEX_FILE"].map(
  (name) => new RegExp(`\\bdelete\\s+process\\.env(?:\\.${name}\\b|\\[\\s*['"\`]${name}['"\`]\\s*\\])`)
);
function dropsGitEnv(text) {
  return DROPS_GIT_ENV.test(text) || DELETES_BY_NAME.every((re) => re.test(text));
}
function callEnd(text, from) {
  let depth = 0;
  let quote = "";
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = "";
      continue;
    }
    if (c === "'" || c === '"' || c === "`") quote = c;
    else if (c === "(") depth++;
    else if (c === ")" && --depth === 0) return i + 1;
  }
  return text.length;
}
function ownEnv(text, at) {
  if (text.startsWith("$`", at)) return false;
  const open = text.indexOf("(", at);
  const call = text.slice(open, callEnd(text, open));
  const env = /\benv\s*:\s*\{([^}]*)\}/.exec(call);
  return env !== null && !/\.\.\./.test(env[1] ?? "");
}
function stripComments(text) {
  let out = "";
  let quote = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i] ?? "";
    if (quote) {
      out += c;
      if (c === "\\") out += text[++i] ?? "";
      else if (c === quote) quote = "";
      continue;
    }
    if (c === "'" || c === '"' || c === "`") {
      quote = c;
      out += c;
    } else if (c === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      out += "\n";
    } else if (c === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      const stop = end < 0 ? text.length : end + 2;
      out += text.slice(i, stop).replace(/[^\n]/g, "");
      i = stop - 1;
    } else out += c;
  }
  return out;
}
function isTest(path) {
  const parts = path.split("/");
  return parts.slice(0, -1).some((p) => p === "test" || p === "tests" || p === "__tests__") || /\.(?:test|spec)\.[^/]+$/.test(path);
}
function codeFiles(root2) {
  return repoFiles(root2).filter(
    (file) => CODE.test(file) && !file.split("/").some((part) => SKIP.has(part))
  );
}
function importsOf(root2, file, text) {
  const specs = [
    ...text.matchAll(
      /(?:\bfrom\s+|\bimport\s*\(\s*|\brequire\(\s*|^\s*import\s+)['"](\.\.?\/[^'"]+)['"]/gm
    )
  ].map((m) => m[1] ?? "");
  return specs.flatMap((spec) => {
    const base = join18(dirname8(file), spec).split(sep3).join("/");
    const stem = base.replace(/\.[cm]?js$/, "");
    const tries = [
      base,
      ...[".ts", ".mts", ".cts", ".tsx", ".js", ".mjs", ".cjs", "/index.ts", "/index.js"].map(
        (ext) => stem + ext
      )
    ];
    const hit = tries.find((p) => existsSync17(join18(root2, p)) && statSync7(join18(root2, p)).isFile());
    return hit === void 0 ? [] : [hit];
  });
}
function setupFiles(root2) {
  const named = [];
  const quoted = (list) => [...list.matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1] ?? "");
  for (const config of readdirSync12(root2).filter(
    (n) => /^(?:vite(?:st)?\.(?:config|workspace)|jest\.config)\.[cm]?[jt]s$/.test(n)
  )) {
    const text = readFileSync17(join18(root2, config), "utf8");
    for (const m of text.matchAll(/setupFiles(?:AfterEnv)?\s*:\s*(\[[^\]]*\]|['"][^'"]+['"])/g))
      named.push(...quoted(m[1] ?? ""));
  }
  if (existsSync17(join18(root2, "bunfig.toml"))) {
    const text = readFileSync17(join18(root2, "bunfig.toml"), "utf8");
    named.push(...quoted(/preload\s*=\s*(\[[^\]]*\]|"[^"]+")/.exec(text)?.[1] ?? ""));
  }
  try {
    const pkg = JSON.parse(readFileSync17(join18(root2, "package.json"), "utf8"));
    for (const key of ["setupFiles", "setupFilesAfterEnv"])
      if (Array.isArray(pkg.jest?.[key])) named.push(...pkg.jest[key].map(String));
    for (const script of Object.values(pkg.scripts ?? {}))
      for (const m of String(script).matchAll(/--(?:preload|import|require|setupFiles)[ =](\S+)/g))
        named.push(m[1] ?? "");
  } catch {
  }
  return named.map(
    (p) => relative10(root2, join18(root2, p.replace(/^<rootDir>\//, ""))).split(sep3).join("/")
  ).filter((p) => existsSync17(join18(root2, p)) && statSync7(join18(root2, p)).isFile());
}
function checkTestGitEnv(root2, report) {
  const texts = /* @__PURE__ */ new Map();
  const read2 = (file) => {
    let text = texts.get(file);
    if (text === void 0) {
      text = stripComments(readFileSync17(join18(root2, file), "utf8"));
      texts.set(file, text);
    }
    return text;
  };
  const drops = (file, depth = 0) => dropsGitEnv(read2(file)) || depth < 3 && importsOf(root2, file, read2(file)).some((f) => drops(f, depth + 1));
  const inheritedGit = (file) => {
    const text = read2(file);
    const runs = new RegExp(RUNS_GIT.source, "g");
    for (const m of text.matchAll(runs)) if (!ownEnv(text, m.index)) return m.index;
    return -1;
  };
  const files = codeFiles(root2).filter(isTest);
  const offenders = files.filter((file) => inheritedGit(file) >= 0);
  if (offenders.length === 0) return;
  if (setupFiles(root2).some((file) => drops(file))) return;
  for (const file of offenders.filter((f) => !drops(f))) {
    const line = read2(file).slice(0, inheritedGit(file)).split("\n").length - 1;
    report.add(
      "TEST_GIT_ENV",
      file,
      line >= 0 ? line + 1 : void 0,
      "This test runs git, and nothing drops the GIT_* variables a git hook exports, so run from a hook its git acts on this checkout instead of its fixture repo.",
      "Drop them in the test preload, as the git-env block in the template's tests/setup.ts does (`npm exec --no -- sidecut-sync` adds it to an existing tests/setup.ts), or in this file before it runs git."
    );
  }
}

// src/server/check/repo/windows.ts
import { existsSync as existsSync18, readFileSync as readFileSync18 } from "node:fs";
import { join as join19 } from "node:path";
var POSIX_SHELLS = /^(?:\/(?:usr\/)?bin\/)?(?:sh|bash|zsh|dash|env)$/;
function lineOf(text, index) {
  return text.slice(0, index).split("\n").length;
}
function readJson3(path) {
  try {
    return JSON.parse(readFileSync18(path, "utf8"));
  } catch {
    return void 0;
  }
}
function checkMcpCommands(root2, report) {
  const files = repoFiles(root2).filter((f) => /(?:^|\/)\.?mcp\.json$/.test(f));
  for (const file of files) {
    const servers = readJson3(join19(root2, file))?.mcpServers;
    if (!servers || typeof servers !== "object") continue;
    for (const [name, server] of Object.entries(servers)) {
      const command = server?.command;
      if (typeof command !== "string") continue;
      const script = /\.(?:sh|bash)$/.test(command);
      if (!POSIX_SHELLS.test(command) && !script) continue;
      report.add(
        "WINDOWS_MCP_SHELL",
        file,
        void 0,
        `Server "${name}" starts with \`${command}\`. A host starts an MCP server directly, with no shell, and Windows has no ${script ? "way to run a shell script that way" : command}, so the server never connects there.`,
        "Start the server with `node` (or the runtime itself) as the template does, and do any setup it needs in that program."
      );
    }
  }
}
var SPLITS_DOLLAR0 = /\$\{0%%?[^}]*\/[^}]*\}/;
var NORMALIZES = /tr\s+['"]?\\\\+['"]?\s+['"]?\/|\$\{0\/\/\\\\+\/\/\}|\$\{0%%?\\\\/;
function shellScripts(root2) {
  return repoFiles(root2).filter((file) => {
    if (file.split("/").some((p) => p === "node_modules" || p === ".git")) return false;
    if (/\.(?:sh|bash)$/.test(file)) return true;
    if (/\.[\w]+$/.test(file)) return false;
    const path = join19(root2, file);
    if (!existsSync18(path)) return false;
    const head = readFileSync18(path, "utf8").slice(0, 64);
    return /^#!\s*\S*\/(?:env\s+)?(?:sh|bash|dash|zsh)\b/.test(head);
  });
}
function checkDollar0(root2, report) {
  for (const file of shellScripts(root2)) {
    const text = readFileSync18(join19(root2, file), "utf8");
    const at = SPLITS_DOLLAR0.exec(text);
    if (!at || NORMALIZES.test(text)) continue;
    report.add(
      "WINDOWS_DOLLAR0",
      file,
      lineOf(text, at.index),
      `\`${at[0]}\` cuts the script's own path at "/". Started from a Windows path written with backslashes, it has no "/", so the script looks for its files in the wrong place.`,
      `Use \`"$(dirname "$0")"\`, which reads either slash, or turn backslashes into slashes first: \`self=$(printf '%s' "$0" | tr '\\\\' '/')\`.`
    );
  }
}
var SETS_HOME = /(?<![\w$])HOME\s*:|stubEnv\(\s*['"`]HOME['"`]|env(?:\.HOME|\[\s*['"`]HOME['"`]\s*\])\s*=(?!=)/;
var USES_ENV = /\b(?:spawn|spawnSync|exec|execSync|execFile|execFileSync|fork|execa|execaSync)\(|\bBun\.spawn|stubEnv\(|process\.env(?:\.\w+|\[[^\]]+\])\s*=(?!=)/;
var COLON_PATH = /\bPATH\s*[:=]\s*`[^`\n]*\}:\$\{[^`\n]*`|['"`]:['"`]\s*\+\s*process\.env\.PATH|process\.env\.PATH\s*\+\s*['"`]:/;
function checkTestEnv(root2, report) {
  for (const file of codeFiles(root2)) {
    const text = stripComments(readFileSync18(join19(root2, file), "utf8"));
    if (isTest(file)) {
      const home = SETS_HOME.exec(text);
      if (home && USES_ENV.test(text) && !text.includes("USERPROFILE"))
        report.add(
          "WINDOWS_TEST_HOME",
          file,
          lineOf(text, home.index),
          "This test sets HOME but not USERPROFILE. On Windows, Node's os.homedir() reads USERPROFILE, so the code under test writes into the real home folder and tests leak state into each other.",
          "Set USERPROFILE to the same folder wherever HOME is set, for example with a helper that returns both."
        );
    }
    const path = COLON_PATH.exec(text);
    if (path)
      report.add(
        "WINDOWS_PATH_JOIN",
        file,
        lineOf(text, path.index),
        'PATH is joined with ":". Windows separates PATH entries with ";", and ":" also appears in every drive letter, so the folders added here are lost.',
        "Join with `delimiter` from 'node:path'."
      );
  }
}
function checkWindows(root2, report) {
  checkMcpCommands(root2, report);
  checkDollar0(root2, report);
  checkTestEnv(root2, report);
}

// src/server/check/repo/repo.ts
var REQUIRED_ENTRIES = [
  ".github",
  ".gitignore",
  "AGENTS.md",
  "CHANGELOG.md",
  "CLAUDE.md",
  "LICENSE",
  "README.md",
  "SECURITY.md",
  "biome.json",
  "package-lock.json",
  "lefthook.yml",
  "package.json",
  "plugins",
  "scripts",
  "tests",
  "evals",
  "tsconfig.json"
];
var OPTIONAL_ENTRIES = [
  // Solo's settings folder, and its settings file before 0.49.0.
  ".solo",
  SOLO_LEGACY_FILE,
  "evals-source.json",
  ".git",
  "node_modules",
  "vitest.config.ts",
  "bin",
  // The server's source since the plugin layout (2.27.0), outside the installed plugin.
  "src",
  "VOICE.md",
  "RELEASING.md",
  "docs",
  ".claude-plugin",
  ".agents",
  REPO_FILE
];
var MARKETPLACES = [".claude-plugin/marketplace.json", ".agents/plugins/marketplace.json"];
var CHECK_STEPS = [
  "biome check .",
  "tsc --noEmit",
  "npm run style",
  "npm test",
  "node scripts/build-server.ts --check"
];
function inOrder2(script, steps) {
  let at = 0;
  for (const step of script.split("&&").map((s) => s.trim())) if (step === steps[at]) at++;
  return at === steps.length;
}
var AGENTS_SECTIONS = ["Read this when", "Commands", "Layout", "Rules", "Decisions"];
var AGENTS_STUBS = {
  "Read this when": "| You're working on | Read |\n| --- | --- |\n| What the plugin does, installing it | [README.md](README.md) |\n| What changed in each version | [CHANGELOG.md](CHANGELOG.md) |",
  Decisions: "- One line per settled decision an agent would otherwise reopen, with no dates or history."
};
function withAgentsSections(text) {
  const lines = text.split("\n");
  const at = /* @__PURE__ */ new Map();
  let fenced2 = false;
  lines.forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) fenced2 = !fenced2;
    const m = fenced2 ? null : /^## (.+?)\s*$/.exec(line);
    if (m?.[1] && !at.has(m[1])) at.set(m[1], i);
  });
  const soloAt = lines.findIndex((l) => l.includes(SOLO_START));
  const inserts = [];
  AGENTS_SECTIONS.forEach((name, index) => {
    const stub = AGENTS_STUBS[name];
    if (at.has(name) || stub === void 0) return;
    const next = AGENTS_SECTIONS.slice(index + 1).map((s) => at.get(s)).find((n) => n !== void 0);
    const where = next ?? (soloAt >= 0 ? soloAt : lines.length);
    inserts.push([where, `## ${name}

${stub}
`]);
  });
  for (const [where, block] of inserts.sort((a, b) => b[0] - a[0])) {
    if (where < lines.length) lines.splice(where, 0, ...block.split("\n"));
    else {
      while (lines.length && lines.at(-1) === "") lines.pop();
      lines.push("", ...block.split("\n"));
    }
  }
  return lines.join("\n");
}
var isRealDir = (path) => {
  const stat = lstatSync5(path);
  return stat.isDirectory() && !stat.isSymbolicLink();
};
var HOST_FOLDERS = [".claude", ".codex"];
function onlyHostState(root2, folder) {
  const dir = join20(root2, folder);
  if (!isRealDir(dir)) return false;
  const top = git(root2, "rev-parse", "--show-toplevel")?.trim();
  if (!top || realpathSync3(top) !== realpathSync3(root2)) return false;
  if (git(root2, "ls-files", "-z", "--", folder) !== "") return false;
  const registered = new Set(
    (git(root2, "worktree", "list", "--porcelain", "-z") ?? "").split("\0").filter((line) => line.startsWith("worktree ")).flatMap((line) => {
      const path = line.slice("worktree ".length);
      return existsSync19(path) ? [realpathSync3(path)] : [];
    })
  );
  return readdirSync13(dir).every((name) => {
    const path = join20(dir, name);
    if (folder === ".claude" && name === "worktrees" && isRealDir(path))
      return readdirSync13(path).every(
        (tree) => isRealDir(join20(path, tree)) && registered.has(realpathSync3(join20(path, tree)))
      );
    return git(root2, "check-ignore", "-q", "--", `${folder}/${name}`) !== void 0;
  });
}
function checkCheckerVersion(root2, report) {
  const read2 = (path) => {
    try {
      return JSON.parse(readFileSync19(join20(root2, path), "utf8"));
    } catch {
      return null;
    }
  };
  const pinned = /#v(\d+\.\d+\.\d+)$/.exec(
    read2("package.json")?.devDependencies?.["sidecut-agentskills"] ?? ""
  )?.[1];
  const installed = read2("node_modules/sidecut-agentskills/package.json")?.version;
  if (pinned && installed && pinned !== installed)
    report.add(
      "REPO_CHECKER_VERSION",
      "package.json",
      void 0,
      `package.json pins sidecut-agentskills v${pinned}, but node_modules holds v${installed}, so \`npm run style\` can differ from CI.`,
      "Run `npm install`, then check again."
    );
}
function checkTopLevel(root2, report) {
  const gitignore = readGitignore(root2);
  const top = git(root2, "rev-parse", "--show-toplevel")?.trim();
  const inGit = Boolean(top && realpathSync3(top) === realpathSync3(root2));
  const entries = readdirSync13(root2).filter(
    (n) => !ignoredBy(gitignore, n) && !(inGit && git(root2, "check-ignore", "-q", "--", n) !== void 0) && !(HOST_FOLDERS.includes(n) && onlyHostState(root2, n))
  );
  for (const name of entries) {
    if (!REQUIRED_ENTRIES.includes(name) && !OPTIONAL_ENTRIES.includes(name)) {
      report.add(
        "REPO_ENTRY_UNEXPECTED",
        name,
        void 0,
        `"${name}" isn't part of the repo layout.`,
        "Move it into the plugin, tests/ or scripts/, or remove it."
      );
    }
  }
  for (const name of REQUIRED_ENTRIES) {
    if (!entries.includes(name))
      report.add(
        "REPO_ENTRY_MISSING",
        name,
        void 0,
        `"${name}" is missing.`,
        "Add it from the template."
      );
  }
}
function checkLicense(root2, report) {
  const license = existsSync19(join20(root2, "LICENSE")) ? readFileSync19(join20(root2, "LICENSE"), "utf8") : "";
  const s = current();
  if (s.license !== "MIT") {
    if (license.trim() === "")
      report.add(
        "REPO_LICENSE",
        "LICENSE",
        1,
        "LICENSE is empty.",
        `Add the ${s.license} licence.`
      );
    return;
  }
  const holder = s.authorName ? escapeRegExp(s.authorName) : ".+";
  if (!new RegExp(`^MIT License\\n\\nCopyright \\(c\\) \\d{4} ${holder}\\n`).test(license)) {
    report.add(
      "REPO_LICENSE",
      "LICENSE",
      1,
      `LICENSE is not MIT with "Copyright (c) <year> ${s.authorName || "<author>"}".`,
      "Copy the template LICENSE."
    );
  }
}
function checkPackage(root2, id2, version, report) {
  const path = join20(root2, "package.json");
  if (!existsSync19(path)) return {};
  const pkg = JSON.parse(readFileSync19(path, "utf8"));
  if (pkg.name !== id2)
    report.add(
      "REPO_PACKAGE_NAME",
      "package.json",
      void 0,
      `Name is not "${id2}".`,
      "Use the plugin id."
    );
  if (version && pkg.version !== version) {
    report.add(
      "VERSION_SYNC",
      "package.json",
      void 0,
      `Version is ${pkg.version}, the manifests say ${version}.`,
      "Make them the same."
    );
  }
  if (!/^npm@\d+\.\d+\.\d+$/.test(String(pkg.packageManager ?? ""))) {
    report.add(
      "REPO_PACKAGE_MANAGER",
      "package.json",
      void 0,
      "`packageManager` is not a pinned npm@x.y.z.",
      "Set it, for example `npm@11.19.1`."
    );
  }
  const scripts = pkg.scripts ?? {};
  if (!inOrder2(scripts.check ?? "", CHECK_STEPS)) {
    report.add(
      "REPO_CHECK_SCRIPT",
      "package.json",
      void 0,
      "`check` leaves out a standard step or changes their order.",
      `Run these in this order, adding the repo's own steps anywhere: \`${CHECK_STEPS.join(" && ")}\`.`
    );
  }
  if (!scripts.style)
    report.add(
      "REPO_STYLE_SCRIPT",
      "package.json",
      void 0,
      "There is no `style` script.",
      'Add `"style": "sidecut-check"`.'
    );
  if (!inOrder2(scripts.build ?? "", ["node scripts/build-server.ts"]))
    report.add(
      "REPO_BUILD_SCRIPT",
      "package.json",
      void 0,
      "`build` does not run `node scripts/build-server.ts`.",
      "Add it, so the bundle and its licences are built the same way everywhere."
    );
  for (const [name, spec] of Object.entries({
    ...pkg.dependencies,
    ...pkg.devDependencies
  })) {
    if (!/^(\d+\.\d+\.\d+|github:[^#]+#.+|file:.+)$/.test(spec)) {
      report.add(
        "REPO_PINNED",
        "package.json",
        void 0,
        `${name} is "${spec}", not a pinned version.`,
        "Pin an exact version, or a tag for a GitHub dependency."
      );
    }
  }
  return scripts;
}
function checkAgents(root2, id2, scripts, report) {
  const path = join20(root2, "AGENTS.md");
  if (!existsSync19(path)) return;
  const text = readFileSync19(path, "utf8");
  const doc = parseMarkdown(path, text);
  checkMarkdown(doc, text, root2, report, { skipH1Case: true });
  const h1 = doc.headings.find((h) => h.level === 1);
  if (h1?.text !== id2)
    report.add("AGENTS_TITLE", "AGENTS.md", h1?.line, `H1 is not "${id2}".`, `Use \`# ${id2}\`.`);
  const found = sections(doc).map((h) => h.text);
  const solo = current().workflow === "solo";
  const before = found.filter((s) => !SOLO_HEADINGS.includes(s));
  if (before.join("|") !== AGENTS_SECTIONS.join("|")) {
    const missing = AGENTS_SECTIONS.filter((s) => !before.includes(s));
    const extra = before.filter((s) => !AGENTS_SECTIONS.includes(s));
    const fixable = extra.length === 0 && missing.length > 0 && missing.every((s) => s in AGENTS_STUBS) && AGENTS_SECTIONS.filter((s) => before.includes(s)).join("|") === before.join("|");
    const parts = [
      missing.length ? `missing ${missing.join(", ")}` : "",
      extra.length ? `not expected: ${extra.join(", ")}` : ""
    ].filter(Boolean);
    report.add(
      "AGENTS_SECTIONS",
      "AGENTS.md",
      void 0,
      `Sections are not ${AGENTS_SECTIONS.join(", ")}${parts.length ? ` (${parts.join("; ")})` : ""}.`,
      fixable ? "Run `npm exec --no -- sidecut-sync --fix`, which adds the missing sections in order, then fill them in." : solo ? `Use exactly those, then the ${SOLO_HEADINGS[0]} section.` : "Use exactly those.",
      fixable ? { what: `Added ${missing.join(" and ")} to AGENTS.md.`, apply: withAgentsSections } : void 0
    );
  }
  const ending = new RegExp(`${escapeRegExp(SOLO_START)}[\\s\\S]*${escapeRegExp(SOLO_END)}\\n$`);
  if (solo && !ending.test(text)) {
    report.add(
      "AGENTS_SOLO",
      "AGENTS.md",
      void 0,
      `AGENTS.md does not end with the ${SOLO_HEADINGS[0]} markers.`,
      SOLO_SETUP
    );
  }
  checkSoloBlock(root2, text, report, true);
  const commands = sections(doc).find((h) => h.text === "Commands");
  if (commands) {
    const rows = tableAfter(doc, commands).slice(1).map((r) => r[0] ?? "");
    const want = Object.keys(scripts).map((s) => `\`npm run ${s}\``);
    if (rows.join() !== want.join()) {
      report.add(
        "AGENTS_COMMANDS",
        "AGENTS.md",
        commands.line,
        "The command table doesn't match package.json scripts.",
        "List every script once, in package.json order."
      );
    }
  }
  const layout2 = sections(doc).find((h) => h.text === "Layout");
  if (layout2 && !doc.lines.slice(layout2.line).join("\n").split(/\n## /)[0]?.includes("```text")) {
    report.add(
      "AGENTS_LAYOUT",
      "AGENTS.md",
      layout2.line,
      "Layout has no `text` tree.",
      "Add a `text` fence with the top two levels."
    );
  }
}
function checkCi(root2, report) {
  const dir = join20(root2, ".github", "workflows");
  if (!existsSync19(join20(dir, "check.yml"))) {
    report.add(
      "CI_MISSING",
      ".github/workflows/check.yml",
      void 0,
      "There is no check workflow.",
      "Copy check.yml from the template."
    );
  }
  if (!existsSync19(join20(dir, "release.yml"))) {
    report.add(
      "CI_RELEASE",
      ".github/workflows/release.yml",
      void 0,
      "There is no release workflow.",
      "Copy release.yml from the template, so merging a version bump publishes it."
    );
  }
  if (!existsSync19(dir)) return;
  for (const name of readdirSync13(dir)) {
    const file = `.github/workflows/${name}`;
    const text = readFileSync19(join20(dir, name), "utf8");
    const free = freeHostedLines(text);
    text.split("\n").forEach((line, i) => {
      const uses = /uses:\s*([^\s#]+)/.exec(line)?.[1];
      if (uses && !uses.startsWith("./") && !/@[0-9a-f]{40}$/.test(uses)) {
        report.add(
          "CI_PIN",
          file,
          i + 1,
          `${uses} is not pinned by full SHA.`,
          "Pin the action to a 40-character commit SHA."
        );
      }
      if (/runs-on:.*(macos|windows)/i.test(line) && !free.has(i + 1)) {
        report.add(
          "CI_RUNNER",
          file,
          i + 1,
          "Job runs on hosted macOS or Windows.",
          "Use `ubuntu-24.04`, or in a private repo the runner picker the repo's CI mode uses. A public repo may use them in a workflow_dispatch-only workflow whose jobs run only `if: ${{ !github.event.repository.private }}`."
        );
      }
      if (/node-version:\s*(?:latest|node|\*)\s*$/.test(line))
        report.add(
          "CI_NODE",
          file,
          i + 1,
          "Node version is not pinned.",
          "Pin an exact Node.js version."
        );
    });
  }
  for (const name of readdirSync13(dir)) {
    const file = `.github/workflows/${name}`;
    for (const line of bunlessToolSteps(readFileSync19(join20(dir, name), "utf8"))) {
      report.add(
        "CI_TOOLS",
        file,
        line,
        "The job's setup-ci-tools action runs on Bun, and this job doesn't install Bun.",
        "Download the tool's pinned build and check its checksum, as the template does."
      );
    }
  }
  const check = existsSync19(join20(dir, "check.yml")) ? readFileSync19(join20(dir, "check.yml"), "utf8") : "";
  const hostedOnly = isHostedOnly(check);
  const release = existsSync19(join20(dir, "release.yml")) ? readFileSync19(join20(dir, "release.yml"), "utf8") : "";
  if (hostedOnly && (/self-hosted/.test(release) || PRIVATE_ACTIONS.test(release))) {
    report.add(
      "CI_RELEASE",
      ".github/workflows/release.yml",
      void 0,
      "A public repo releases on a self-hosted runner or with an action from a private repo.",
      "Run the release job on `ubuntu-24.04` with public actions only; gh is already there."
    );
  }
  if (check && current().ci === "hosted" && !hostedOnly) {
    report.add(
      "CI_PICKER",
      ".github/workflows/check.yml",
      void 0,
      "check.yml doesn't run every job on ubuntu-24.04, which hosted CI needs.",
      "Copy check.yml from the hosted CI template."
    );
  } else if (check && !check.includes("/pick-runner@") && !hostedOnly) {
    report.add(
      "CI_PICKER",
      ".github/workflows/check.yml",
      void 0,
      "check.yml neither uses the runner picker nor runs every job on ubuntu-24.04.",
      "Copy the runner job from the template; a public repo runs every job on ubuntu-24.04 instead."
    );
  }
}
function bunlessToolSteps(workflow) {
  const lines = workflow.split("\n");
  const start = lines.findIndex((line) => /^jobs:\s*(#.*)?$/.test(line));
  if (start < 0) return [];
  const found = [];
  let jobIndent = -1;
  let hasBun = false;
  for (let i = start + 1; i < lines.length; i++) {
    const line = (lines[i] ?? "").replace(/(^|\s+)#.*$/, "");
    if (line.trim() === "") continue;
    const indent = line.length - line.trimStart().length;
    if (indent === 0) break;
    if (jobIndent < 0) jobIndent = indent;
    if (indent === jobIndent) hasBun = false;
    const uses = /uses:\s*(\S+)/.exec(line)?.[1] ?? "";
    if (uses.includes("/setup-bun@")) hasBun = true;
    if (uses.includes("/actions/setup-ci-tools@") && !hasBun) found.push(i + 1);
  }
  return found;
}
function filesUnder2(root2, dir, ignored) {
  const path = join20(root2, dir);
  if (!existsSync19(path)) return [];
  if (!lstatSync5(path).isDirectory()) return [dir];
  return readdirSync13(path).filter((name) => name !== ".DS_Store" && !ignoredBy(ignored, name)).flatMap((name) => filesUnder2(root2, `${dir}/${name}`, ignored));
}
function checkInstallSource(root2, id2, repo, report) {
  const check = join20(root2, ".github", "workflows", "check.yml");
  const s = current();
  const org = s.org || "<owner>";
  const market = marketplaceName(id2, s);
  const hostedOnly = existsSync19(check) && isHostedOnly(readFileSync19(check, "utf8"));
  const hasOwn = MARKETPLACES.some((file) => existsSync19(join20(root2, file)));
  const isPublic = !s.marketplace || hostedOnly;
  const gitignore = readGitignore(root2);
  const found = [".claude-plugin", ".agents"].flatMap((dir) => filesUnder2(root2, dir, gitignore));
  const extra = found.filter((f) => !MARKETPLACES.includes(f));
  for (const file of extra)
    report.add(
      "REPO_MARKETPLACE",
      file,
      void 0,
      `"${file}" isn't part of the repo layout; the root .claude-plugin/ and .agents/ hold only a public repo's marketplace files.`,
      "Move it into the plugin, or remove it."
    );
  if (s.marketplace && s.ci === "hosted" && !hasOwn) return;
  if (!isPublic) {
    for (const file of found.filter((f) => MARKETPLACES.includes(f)))
      report.add(
        "REPO_MARKETPLACE",
        file,
        void 0,
        "A private repo has its own marketplace.",
        `List the plugin from the ${market} marketplace only; a public repo, whose jobs all run on ubuntu-24.04, keeps one.`
      );
    return;
  }
  const [claudeFile, codexFile] = MARKETPLACES;
  const how = "Write it as the house style's Install source section shows.";
  for (const file of MARKETPLACES) {
    if (!existsSync19(join20(root2, file)))
      report.add(
        "REPO_MARKETPLACE",
        file,
        void 0,
        s.marketplace ? `A public repo has no ${file}, so only people with access to the ${market} marketplace can install it.` : `There is no ${file}, so nobody can add this repo as a marketplace.`,
        how
      );
  }
  const only = (file, source) => {
    if (!existsSync19(join20(root2, file))) return;
    const marketplace = readJson4(join20(root2, file));
    const plugins = marketplace.plugins;
    const ok = marketplace.name === id2 && Array.isArray(plugins) && plugins.length === 1 && plugins[0]?.name === id2 && source(plugins[0]);
    if (!ok)
      report.add(
        "REPO_MARKETPLACE",
        file,
        void 0,
        `${file} doesn't list only plugins/${id2} under the marketplace name ${id2}.`,
        how
      );
  };
  const path = `./plugins/${id2}`;
  only(claudeFile, (entry) => entry.source === path);
  only(codexFile, (entry) => {
    const source = entry.source;
    return source?.source === "local" && source.path === path;
  });
  const readme = existsSync19(join20(root2, "README.md")) ? readFileSync19(join20(root2, "README.md"), "utf8") : "";
  const install = /\n## Install\n([\s\S]*?)(?=\n## |$)/.exec(readme)?.[1] ?? "";
  const add = `marketplace add ${org}/${repo}`;
  const named = new Set(
    [...install.matchAll(/plugin (?:install|add) [\w.-]+@([\w.-]+)/g)].map((m) => m[1])
  );
  const added = new Set(
    [...install.matchAll(/plugin marketplace add (\S+)/g)].map((m) => m[1]?.replace(/`$/, ""))
  );
  for (const source of added) {
    if (source !== `${org}/${repo}`)
      report.add(
        "README_INSTALL",
        "README.md",
        void 0,
        `The Install section adds the marketplace ${source}, which isn't this repo.`,
        `Add \`${org}/${repo}\` instead.`
      );
  }
  for (const marketplace of named) {
    if (marketplace !== id2)
      report.add(
        "README_INSTALL",
        "README.md",
        void 0,
        `The Install section installs from ${marketplace}, a marketplace this public repo doesn't provide.`,
        `Install ${id2}@${id2} after \`/plugin ${add}\` in Claude Code and \`codex plugin ${add}\` in Codex.`
      );
  }
  const steps = [
    `/plugin ${add}`,
    `/plugin install ${id2}@${id2}`,
    `codex plugin ${add}`,
    `codex plugin add ${id2}@${id2}`
  ];
  const lines = new Set(install.split("\n").map((line) => line.replace(/\s+#.*$/, "").trim()));
  const missing = steps.filter((step) => !lines.has(step));
  if (missing.length > 0)
    report.add(
      "README_INSTALL",
      "README.md",
      void 0,
      `The Install section is missing ${missing.map((step) => `\`${step}\``).join(", ")}.`,
      "Use the public install steps from the house style's Install source section."
    );
}
function checkSolo(root2, report) {
  if (current().workflow !== "solo") return;
  const file = soloSettings(root2);
  if (!file) {
    report.add(
      "SOLO_REQUIRED",
      SOLO_FILE,
      void 0,
      `There is no ${SOLO_FILE} (or ${SOLO_LEGACY_FILE}, before Solo 0.49.0), which the repo's workflow reads.`,
      SOLO_SETUP
    );
    return;
  }
  checkSoloSettings(root2, report);
  const required = requiredChecks(readFileSync19(join20(root2, file), "utf8"));
  if (!required.includes("check")) {
    report.add(
      "SOLO_REQUIRED",
      file,
      void 0,
      '`required_checks` does not include "check".',
      'Add "check" to required_checks.'
    );
  }
  const runs = workflowChecks(root2);
  if (runs === null) return;
  for (const name of required.filter((name2) => !runs(name2)))
    report.add(
      "SOLO_REQUIRED",
      file,
      void 0,
      `\`required_checks\` lists "${name}", but no job in .github/workflows/ reports a check by that name, so the merge gate waits for one that never runs.`,
      "Remove it from required_checks, or add the job. A check another service reports goes under the keep list in package.json with its source."
    );
}
function requiredChecks(toml) {
  try {
    const value = parse(toml).required_checks;
    return Array.isArray(value) ? value.filter((v) => typeof v === "string") : [];
  } catch {
    return [];
  }
}
function workflowChecks(root2) {
  const dir = join20(root2, ".github", "workflows");
  if (!existsSync19(dir)) return null;
  const names = readdirSync13(dir).filter((file) => /\.ya?ml$/.test(file)).flatMap((file) => jobsOf(readFileSync19(join20(dir, file), "utf8"))).map((job) => job.title ?? job.name);
  const patterns = names.map(
    (name) => new RegExp(
      `^${name.split(/\$\{\{[^}]*\}\}/).map(escapeRegExp).join(".*")}(?: \\(.*\\)| / .*)?$`
    )
  );
  return (check) => patterns.some((pattern) => pattern.test(check));
}
function readJson4(path) {
  try {
    return JSON.parse(readFileSync19(path, "utf8"));
  } catch {
    return {};
  }
}
function identify(root2) {
  const pluginsDir = join20(root2, "plugins");
  const plugins = existsSync19(pluginsDir) ? readdirSync13(pluginsDir).filter((n) => n !== ".DS_Store") : [];
  const only = plugins.length === 1 ? plugins[0] ?? "" : "";
  const manifest = readJson4(join20(pluginsDir, only, ".claude-plugin", "plugin.json"));
  const pkg = existsSync19(join20(root2, "package.json")) ? readJson4(join20(root2, "package.json")) : readJson4(join20(root2, "web", "package.json"));
  const settings = repoSettings(root2);
  const owner = settings.org ? escapeRegExp(settings.org) : "[\\w.-]+";
  const repo = new RegExp(`^https:\\/\\/github\\.com\\/${owner}\\/([\\w.-]+)$`).exec(
    String(manifest.repository ?? "")
  )?.[1] ?? "";
  const keep = packageConfig(pkg).keep ?? {};
  const olderName = Boolean(settings.prefix) && only === `${settings.prefix}${repo}` && pkg.name === only;
  const renamed = pkg.name === only && Object.hasOwn(keep, "REPO_PLUGIN_ID");
  if (only && repo && (repo === only || olderName || renamed))
    return {
      plugins,
      id: only,
      plugin: only,
      repo,
      scope: `Checked the whole repo for ${only}.`,
      keep
    };
  const scope2 = !only ? `Checked ${plugins.length} plugins only: the repo holds ${plugins.length === 0 ? "none" : "more than one"}.` : `Checked the plugin only: its manifest points at ${repo || `no ${settings.org || "GitHub"} repo`}, not a repo that exists only for ${only}.`;
  return { plugins, id: null, plugin: only || null, repo, scope: scope2, keep };
}
function reportSync(root2, vars, report) {
  for (const change of planSync(root2, { ...vars, version: ownVersion })) {
    if (change.code) continue;
    report.add(
      "REPO_SYNC",
      change.file,
      void 0,
      change.what,
      "Run `npm exec --no -- sidecut-sync`. If this repo got it right, change the template in sidecut-agentskills instead."
    );
  }
}
var ROOT_PLUGIN_PARTS = [
  ".claude-plugin/plugin.json",
  ".codex-plugin/plugin.json",
  ".antigravity-plugin/plugin.json",
  ".mcp.json",
  "mcp.json",
  "skills/",
  "hooks/",
  "agents/",
  "references/",
  "assets/"
];
function reportRootPlugin(root2, manifest, report) {
  const name = String(readJson4(join20(root2, manifest)).name ?? "");
  const id2 = /^[a-z0-9][a-z0-9-]*$/.test(name) ? name : "<plugin-id>";
  const parts = ROOT_PLUGIN_PARTS.filter((part) => existsSync19(join20(root2, part)));
  const also = [
    existsSync19(join20(root2, "server")) ? "the server's source into src/server/" : "",
    existsSync19(join20(root2, "commands")) ? "each command into a skill" : ""
  ].filter(Boolean);
  report.add(
    "REPO_NO_PLUGINS",
    manifest,
    void 0,
    `The plugin's manifest is ${manifest}, at the repo root, and there is no plugins/ folder: the layout from before plugins/<plugin-id>/, so the plugin and the repo files the template keeps aren't checked.`,
    `Move the plugin into plugins/${id2}/ (${parts.map((part) => `\`${part}\``).join(", ")})${also.length ? `, ${also.join(" and ")}` : ""}, then run \`npm exec --no -- sidecut-sync --fix\` for the files sync writes and check again. agentskills-rebuild makes the whole move and proves nothing was lost.`
  );
}
function checkBiomeSchema(root2, report) {
  const mismatch = biomeSchemaMismatch(root2);
  if (!mismatch) return;
  report.add(
    "BIOME_SCHEMA",
    "biome.json",
    mismatch.line,
    `biome.json points to schema ${mismatch.schema}, while package.json pins @biomejs/biome ${mismatch.want}.`,
    "Run `npm exec --no -- sidecut-sync` or `npx @biomejs/biome migrate --write`.",
    {
      what: `Align biome.json $schema with @biomejs/biome ${mismatch.want}.`,
      apply: (text) => replaceBiomeSchema(text, mismatch.want)
    }
  );
}
function checkRepo(root2, report, options = {}) {
  useSettings(repoSettings(root2));
  const pluginsDir = join20(root2, "plugins");
  const { plugins, id: only, plugin, repo: repoName2, scope: scope2, keep } = identify(root2);
  const fleet = readFleet(root2);
  const { kind, how } = repoKind(root2, fleet, Boolean(only), report);
  const said = {
    declared: "declared in package.json",
    listed: "from the fleet's repo index",
    inferred: "guessed from its files"
  }[how];
  if (kind !== "plugin" || options.fast) {
    report.scope = `Checked the whole repo as ${/^[aeiou]/.test(kind) ? "an" : "a"} ${kind} repo (${said})${plugins.length && !options.fast ? `, with ${plugins.join(", ")}` : ""}${options.fast ? ", fast rules only" : ""}.`;
    if (!options.fast) {
      for (const id3 of plugins) checkPlugin(join20(pluginsDir, id3), root2, report, null);
      if (plugin)
        reportSync(root2, { id: plugin, repo: repoName2, scope: only ? "whole" : "beside" }, report);
      checkTestGitEnv(root2, report);
      checkWindows(root2, report);
    }
    if (kind !== "plugin") checkShape(root2, kind, report);
    else checkDocSet(root2, kind, report);
    checkSkillDocs(root2, report);
    checkDocs(root2, kind, fleet, report);
    checkModelIds(root2, report);
    checkBiomeSchema(root2, report);
    report.applyKeep(keep);
    return;
  }
  const rootManifest = rootPluginManifest(root2);
  if (rootManifest) {
    report.scope = `Checked the whole repo as a plugin repo (${said}): its plugin is at the repo root, in the layout from before plugins/<plugin-id>/.`;
    reportRootPlugin(root2, rootManifest, report);
    checkDocSet(root2, kind, report);
    checkSkillDocs(root2, report);
    checkDocs(root2, kind, fleet, report);
    checkModelIds(root2, report);
    checkBiomeSchema(root2, report);
    report.applyKeep(keep);
    return;
  }
  if (!existsSync19(pluginsDir)) {
    report.add(
      "REPO_NO_PLUGINS",
      "plugins",
      void 0,
      "There is no plugins/ folder.",
      "Put the plugin in plugins/<plugin-id>/."
    );
    return;
  }
  report.scope = scope2;
  if (!only) {
    for (const id3 of plugins) checkPlugin(join20(pluginsDir, id3), root2, report, null);
    if (plugin) reportSync(root2, { id: plugin, repo: repoName2, scope: "beside" }, report);
    checkTestGitEnv(root2, report);
    checkWindows(root2, report);
    checkDocSet(root2, kind, report);
    checkSkillDocs(root2, report);
    checkDocs(root2, kind, fleet, report);
    checkModelIds(root2, report);
    checkBiomeSchema(root2, report);
    report.applyKeep(keep);
    return;
  }
  const id2 = only;
  const pluginDir = join20(pluginsDir, id2);
  if (repoName2 !== id2 && id2 !== `${current().prefix}${repoName2}`)
    report.add(
      "REPO_PLUGIN_ID",
      "package.json",
      void 0,
      `Plugin ${id2} retains the repository name ${repoName2}.`,
      "Keep REPO_PLUGIN_ID with the reason for retaining the repository name."
    );
  const { version } = checkPlugin(pluginDir, root2, report, repoName2);
  checkTopLevel(root2, report);
  checkLicense(root2, report);
  const scripts = checkPackage(root2, id2, version, report);
  checkCheckerVersion(root2, report);
  checkAgents(root2, id2, scripts, report);
  checkCi(root2, report);
  checkInstallSource(root2, id2, repoName2, report);
  checkSolo(root2, report);
  for (const name of ["README.md", "LICENSE", "CHANGELOG.md"]) {
    const a = join20(root2, name);
    const b = join20(pluginDir, name);
    if (existsSync19(a) && existsSync19(b) && readFileSync19(a, "utf8") !== readFileSync19(b, "utf8")) {
      report.add(
        "REPO_COPY",
        name,
        void 0,
        `${name} differs from plugins/${id2}/${name}.`,
        "Keep the two copies identical."
      );
    }
  }
  reportSync(root2, { id: id2, repo: repoName2, scope: "whole" }, report);
  checkTestGitEnv(root2, report);
  checkWindows(root2, report);
  const security = join20(root2, "SECURITY.md");
  if (existsSync19(security)) {
    const text = readFileSync19(security, "utf8");
    checkMarkdown(parseMarkdown(security, text), text, root2, report);
  }
  checkDocSet(root2, kind, report);
  checkSkillDocs(root2, report);
  checkDocs(root2, kind, fleet, report);
  checkModelIds(root2, report);
  checkBiomeSchema(root2, report);
  report.applyKeep(keep);
}

// scripts/sync.ts
var usage = `Usage: sidecut-sync [<repo>] [--check] [--force] [--fix]

Brings a plugin repo up to date with Agentskills: the plugin layout (2.27.0: guides in references/,
kits in assets/, the bundled server in scripts/, its source in src/server/), the files it owns, the
blocks marked agentskills:start (sidecut:start in older and Sidecut repos), and the shared tool
versions in package.json. Uses the installed, pinned version of Agentskills. Paths and rules listed under
agentskills.keep (or sidecut.keep) in package.json are left alone.

  --check    change nothing; list what would change and exit 1 if anything would
  --force    also overwrite files with uncommitted changes
  --fix      also fix what sidecut-check finds that has one right answer, in a repo of any
             kind: the Solo block, CLAUDE.md's import of AGENTS.md and the retired studio name`;
var { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    check: { type: "boolean" },
    force: { type: "boolean" },
    fix: { type: "boolean" },
    help: { type: "boolean" }
  }
});
if (values.help) {
  console.log(usage);
  process.exit(0);
}
var root = resolve2(positionals[0] ?? ".");
var who = identify(root);
var id = who.id ?? who.plugin;
var planned;
function planFixes() {
  if (planned) return planned;
  const report = new Report();
  checkRepo(root, report);
  const byFile = /* @__PURE__ */ new Map();
  for (const fix of report.fixes) {
    const path = join21(root, fix.file);
    const entry = byFile.get(fix.file) ?? {
      what: [],
      next: existsSync20(path) ? readFileSync20(path, "utf8") : ""
    };
    const next = fix.apply(entry.next);
    if (next === entry.next) continue;
    if (!entry.what.includes(fix.what)) entry.what.push(fix.what);
    byFile.set(fix.file, { ...entry, next });
  }
  planned = [...byFile].map(([file, entry]) => ({ file, ...entry }));
  return planned;
}
function guard(files) {
  if (values.check || values.force || files.length === 0) return;
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_"))
  );
  const dirty = spawnSync5("git", ["status", "--porcelain", "--", ...files], {
    cwd: root,
    encoding: "utf8",
    env
  });
  if (dirty.status !== 0) {
    console.error(
      "This folder is not a git repo, so a change could not be undone. Pass --force to sync anyway."
    );
    process.exit(1);
  }
  if (dirty.stdout.trim() !== "") {
    console.error(
      `These files have uncommitted changes, so nothing was changed:
${dirty.stdout}Commit or stash them first, or pass --force.`
    );
    process.exit(1);
  }
}
function runFixes(guarded = false) {
  const fixes = planFixes();
  if (!guarded) guard(fixes.map((f) => f.file));
  for (const fix of fixes) {
    if (values.check) console.log(`Would fix ${fix.file}: ${fix.what.join(" ")}`);
    else {
      mkdirSync5(dirname9(join21(root, fix.file)), { recursive: true });
      writeFileSync5(join21(root, fix.file), fix.next);
      console.log(`Fixed ${fix.file}: ${fix.what.join(" ")}`);
    }
  }
  return fixes.length > 0;
}
if (!id) {
  if (values.fix) {
    const found = runFixes();
    if (!found) console.log("Nothing to fix.");
    process.exit(values.check && found ? 1 : 0);
  }
  console.log(`Nothing to sync. ${who.scope} Pass --fix to fix what the checker can.`);
  process.exit(0);
}
var scope = who.id ? "whole" : "beside";
if (scope === "beside")
  console.log(
    `Syncing ${id} and the repo files that already follow the template: the repo ships it beside other work.`
  );
var layout = planLayout(root, id, ownVersion, { server: scope === "whole" });
if (layout.moves.length > 0 || layout.removes.length > 0) {
  if (values.check) {
    for (const { from, to } of layout.moves) console.log(`Would move ${from} to ${to}`);
    for (const { file } of layout.pointers) console.log(`Would leave a pointer at ${file}`);
    for (const file of layout.removes) console.log(`Would remove the old pointer at ${file}`);
  } else {
    guard(["."]);
    applyLayout(root, id, layout);
    for (const { from, to } of layout.moves) console.log(`Moved ${from} to ${to}`);
    for (const { file } of layout.pointers)
      console.log(`Left a one-line pointer at ${file} for one release`);
    for (const file of layout.removes)
      console.log(`Removed the old pointer at ${file}: its release is over`);
  }
}
for (const { file, why } of layout.listed) console.log(`Left for you: ${file}: ${why}`);
var keys = Object.keys(who.keep);
var changes = planSync(
  root,
  { id, repo: who.repo, version: ownVersion, scope },
  (file, code) => keys.some(
    (key) => keepCovers(key, "REPO_SYNC", file) || code !== void 0 && keepCovers(key, code, file)
  )
);
if (layout.moves.length === 0 && layout.removes.length === 0 || values.check)
  guard([
    ...OWNED_FILES,
    ...BLOCK_FILES,
    SETUP_FILE,
    pluginOwnedFile(id),
    ...pluginSharedFiles(id),
    ...pluginSyncFiles(id),
    ...guideMoveFiles(root, id),
    ...changes.filter(({ file }) => file.startsWith("evals/")).map(({ file }) => file),
    "package.json",
    lockfileOf(root),
    ...changes.some((c) => c.file === "biome.json") ? ["biome.json"] : [],
    ...values.fix ? planFixes().map((f) => f.file) : []
  ]);
if (changes.length === 0) {
  if ((layout.moves.length > 0 || layout.removes.length > 0) && values.check) process.exit(1);
  console.log(`Up to date with sidecut-agentskills v${ownVersion}.`);
  const fixed = values.fix && runFixes(true);
  process.exit(values.check && fixed ? 1 : 0);
}
if (values.check) {
  for (const change of changes) console.log(`Would change ${change.file}: ${change.what}`);
  process.exit(1);
}
var left = applySync(root, changes);
planned = void 0;
if (values.fix) runFixes(true);
for (const change of changes)
  if (change.next !== null) console.log(`Changed ${change.file}: ${change.what}`);
if (changes.some((c) => c.file === "package.json")) {
  const [cmd, args] = installCommand(root);
  const install = process.platform === "win32" ? spawnSync5([cmd, ...args].join(" "), { cwd: root, stdio: "inherit", shell: true }) : spawnSync5(cmd, args, { cwd: root, stdio: "inherit" });
  if (install.error) {
    console.error(`Could not run ${cmd} ${args.join(" ")}: ${install.error.message}`);
    process.exit(1);
  }
  if (install.status !== 0) process.exit(install.status ?? 1);
}
if (left.length > 0) {
  console.error(`
${left.map((c) => c.what).join("\n")}`);
  process.exit(1);
}
console.log(
  `
Synced with sidecut-agentskills v${ownVersion}. Review the diff: where this repo was ahead, change the template instead and keep the repo's version under the keep list in package.json until it lands.`
);
/*! Bundled license information:

smol-toml/dist/error.js:
smol-toml/dist/primitive.js:
smol-toml/dist/date.js:
smol-toml/dist/extract.js:
smol-toml/dist/util.js:
smol-toml/dist/struct.js:
smol-toml/dist/parse.js:
smol-toml/dist/stringify.js:
smol-toml/dist/index.js:
  (*!
   * Copyright (c) Squirrel Chat et al., All rights reserved.
   * SPDX-License-Identifier: BSD-3-Clause
   *
   * Redistribution and use in source and binary forms, with or without
   * modification, are permitted provided that the following conditions are met:
   *
   * 1. Redistributions of source code must retain the above copyright notice, this
   *    list of conditions and the following disclaimer.
   * 2. Redistributions in binary form must reproduce the above copyright notice,
   *    this list of conditions and the following disclaimer in the
   *    documentation and/or other materials provided with the distribution.
   * 3. Neither the name of the copyright holder nor the names of its contributors
   *    may be used to endorse or promote products derived from this software without
   *    specific prior written permission.
   *
   * THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
   * ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
   * WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
   * DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
   * FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
   * DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
   * SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
   * CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
   * OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
   * OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
   *)
*/
