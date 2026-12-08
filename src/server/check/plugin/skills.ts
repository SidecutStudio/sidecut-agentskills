import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import {
  defaultPromptOf,
  isSkillName,
  listFiles,
  skillPrefixOf,
  skillTitleOf,
} from '../../scaffold.ts';
import { type Report, relativePosix, sentences } from '../core/report.ts';
import type { ServerTools } from '../core/server.ts';
import { checkMarkdown, type MarkdownDoc, parseMarkdown, prose } from '../docs/markdown.ts';

export type SkillInfo = {
  name: string;
  description: string;
  firstSentence: string;
  /** Claude Code never starts it on its own, so Codex mustn't either. */
  manualOnly: boolean;
};

const FRONTMATTER_ORDER = [
  'name',
  'description',
  'argument-hint',
  'allowed-tools',
  'user-invocable',
  'disable-model-invocation',
  'paths',
  'model',
  'effort',
  'context',
  'agent',
];
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const SUPPORT_FOLDERS: Record<string, RegExp> = {
  references: /^[a-z0-9]+(-[a-z0-9]+)*\.md$/,
  examples: /^[a-z0-9]+(-[a-z0-9]+)*\.md$/,
  scripts: /^[a-z]+(-[a-z]+)+\.mjs$/,
  // Files the skill uses as they are: templates, schemas, sample data, an example program.
  assets: /^[a-z0-9]+(-[a-z0-9]+)*(\.[a-z0-9]+)+$/,
};
// Backticked names that read as MCP tools: a verb, then an object, in snake_case.
const TOOL_NAME =
  /^(get|list|add|check|scaffold|create|update|delete|remove|set|run|publish|call|search|fetch|read|write|send|start|stop)(_[a-z]+)+$/;
const DESCRIPTION_SHAPE = /^[A-Z][a-z]+s [^.]*(\.[^ ][^.]*)*\. Use when .+\.$/;
const DESCRIPTION_MACHINERY =
  /\b(worktrees?|mcp|manifests?|ci|traces?|harness(?:es)?|orchestration|pipelines?|lifecycles?|workflows?|seamless(?:ly)?|production-grade|powerful|robust)\b|\b\d+\s+(?:tests?|pull requests?|PRs?|skills?|tools?)\b/i;

type Frontmatter = { keys: string[]; values: Map<string, string>; lines: Map<string, number> };

function parseFrontmatter(lines: string[]): Frontmatter {
  const keys: string[] = [];
  const values = new Map<string, string>();
  const lineOf = new Map<string, number>();
  lines.forEach((line, i) => {
    const match = /^([a-z-]+):(?: (.*))?$/.exec(line);
    if (!match) return;
    const key = match[1] ?? '';
    keys.push(key);
    values.set(key, match[2] ?? '');
    lineOf.set(key, i + 2);
  });
  return { keys, values, lines: lineOf };
}

function checkFrontmatter(
  name: string,
  lines: string[] | null,
  file: string,
  report: Report,
  tools: ServerTools | null,
  plugin: string,
): SkillInfo | null {
  if (!lines) {
    report.add(
      'SKILL_FRONTMATTER',
      file,
      1,
      'SKILL.md has no frontmatter.',
      'Start with `---`, `name` and `description`.',
    );
    return null;
  }
  const fm = parseFrontmatter(lines);
  const unknown = fm.keys.filter((k) => !FRONTMATTER_ORDER.includes(k));
  for (const key of unknown) {
    report.add(
      'SKILL_FIELD_UNKNOWN',
      file,
      fm.lines.get(key),
      `Field "${key}" isn't used.`,
      `Use only: ${FRONTMATTER_ORDER.join(', ')}.`,
    );
  }
  const known = fm.keys.filter((k) => FRONTMATTER_ORDER.includes(k));
  const sorted = [...known].sort(
    (a, b) => FRONTMATTER_ORDER.indexOf(a) - FRONTMATTER_ORDER.indexOf(b),
  );
  if (known.join() !== sorted.join()) {
    report.add(
      'SKILL_FIELD_ORDER',
      file,
      2,
      'Frontmatter fields are out of order.',
      `Order them: ${sorted.join(', ')}.`,
    );
  }
  if (fm.values.get('name') !== name) {
    report.add(
      'SKILL_NAME_FIELD',
      file,
      fm.lines.get('name'),
      '`name` differs from the folder name.',
      `Set \`name: ${name}\`.`,
    );
  }
  const raw = fm.values.get('description') ?? '';
  const quoted = /^"([^"]*)"$/.exec(raw);
  if (!quoted) {
    report.add(
      'SKILL_DESCRIPTION_QUOTES',
      file,
      fm.lines.get('description'),
      'Description is not one double-quoted line.',
      'Write `description: "..."` on one line.',
    );
    return null;
  }
  const description = quoted[1] ?? '';
  if (description.length > 400) {
    report.add(
      'SKILL_DESCRIPTION_LENGTH',
      file,
      fm.lines.get('description'),
      `Description is ${description.length} characters.`,
      'Keep it to 400 or fewer.',
    );
  }
  if (!DESCRIPTION_SHAPE.test(description)) {
    report.add(
      'SKILL_DESCRIPTION_SHAPE',
      file,
      fm.lines.get('description'),
      'Description needs a capability and concrete trigger.',
      'Describe what the skill does, then when to use it. Add an exclusion only if useful.',
    );
  }
  const firstSentence = sentences(description)[0] ?? '';
  if (DESCRIPTION_MACHINERY.test(firstSentence)) {
    report.add(
      'SKILL_DESCRIPTION_MACHINERY',
      file,
      fm.lines.get('description'),
      'Description first line leads with machinery or counts instead of user outcome.',
      'Lead with what the skill does for the user in their own words; move machinery words after the first sentence.',
    );
  }
  if (fm.keys.includes('allowed-tools')) {
    const start = (fm.lines.get('allowed-tools') ?? 0) - 1;
    // This plugin's MCP tools are named mcp__plugin_<plugin>_<server>__<tool> in Claude Code.
    const own = `mcp__plugin_${plugin}_${skillPrefixOf(plugin)}__`;
    for (let i = start; /^ {2}- /.test(lines[i] ?? ''); i++) {
      const entry = (lines[i] ?? '').slice(4).trim();
      if (!entry.startsWith('mcp__')) continue;
      const tool = entry.startsWith(own) ? entry.slice(own.length) : null;
      if (!tool || (tools && !tools.has(tool))) {
        report.add(
          'SKILL_ALLOWED_MCP',
          file,
          i + 2,
          `\`${entry}\` isn't one of this plugin's MCP tools.`,
          `Name a tool the server has, as \`${own}<tool>\`.`,
        );
      }
    }
    if (fm.values.get('allowed-tools') !== '' || !/^ {2}- \S/.test(lines[start] ?? '')) {
      report.add(
        'SKILL_ALLOWED_TOOLS',
        file,
        start + 1,
        '`allowed-tools` is not a YAML list.',
        'List each tool on its own `  - ` line.',
      );
    }
  }
  if (fm.keys.includes('user-invocable') && fm.values.get('user-invocable') !== 'false') {
    report.add(
      'SKILL_DEFAULT_FIELD',
      file,
      fm.lines.get('user-invocable'),
      '`user-invocable` repeats its default.',
      'Remove it, or set it to `false`.',
    );
  }
  if (
    fm.keys.includes('disable-model-invocation') &&
    fm.values.get('disable-model-invocation') !== 'true'
  ) {
    report.add(
      'SKILL_DEFAULT_FIELD',
      file,
      fm.lines.get('disable-model-invocation'),
      '`disable-model-invocation` repeats its default.',
      'Remove it, or set it to `true`.',
    );
  }
  const effort = fm.values.get('effort');
  if (effort !== undefined && !EFFORTS.includes(effort)) {
    report.add(
      'SKILL_EFFORT',
      file,
      fm.lines.get('effort'),
      `\`effort: ${effort}\` isn't a level.`,
      `Use one of ${EFFORTS.join(', ')}.`,
    );
  }
  const context = fm.values.get('context');
  const forked = context === 'fork' && Boolean(fm.values.get('agent'));
  if ((context !== undefined || fm.keys.includes('agent')) && !forked) {
    report.add(
      'SKILL_FORK',
      file,
      fm.lines.get('context') ?? fm.lines.get('agent'),
      '`context` and `agent` are not set together.',
      'Use `context: fork` with `agent: <subagent>`, or neither.',
    );
  }
  return {
    name,
    description,
    firstSentence,
    manualOnly: fm.values.get('disable-model-invocation') === 'true',
  };
}

function supportFiles(dir: string): string[] {
  return Object.keys(SUPPORT_FOLDERS).flatMap((folder) =>
    existsSync(join(dir, folder))
      ? readdirSync(join(dir, folder))
          // Only files: a folder nested in a support folder is reported by checkLayout.
          .filter((f) => statSync(join(dir, folder, f)).isFile())
          .map((f) => `${folder}/${f}`)
      : [],
  );
}

function checkLayout(dir: string, root: string, report: Report): void {
  for (const path of listFiles(dir)) {
    const rel = relativePosix(dir, path);
    const file = relative(root, path);
    if (rel === 'SKILL.md' || rel === 'agents/openai.yaml') continue;
    const [folder, name, ...rest] = rel.split('/');
    const pattern = SUPPORT_FOLDERS[folder ?? ''];
    if (!pattern || rest.length > 0 || !pattern.test(name ?? '')) {
      report.add(
        'SKILL_FILE_UNEXPECTED',
        file,
        undefined,
        'File is not part of the skill layout.',
        'Keep only SKILL.md, agents/openai.yaml, references/, examples/, scripts/ and assets/ files, one level deep.',
      );
    }
  }
  if (!existsSync(join(dir, 'agents', 'openai.yaml'))) {
    report.add(
      'SKILL_OPENAI_YAML',
      relative(root, dir),
      undefined,
      'Skill has no agents/openai.yaml.',
      'Add it with display_name, short_description and default_prompt.',
    );
  }
}

/** The skill's agents/openai.yaml, exactly: how Codex lists it, and its invocation policy. */
export function openAiYamlOf(info: SkillInfo, title: string, brandColor: string): string {
  return [
    'interface:',
    `  display_name: "${title}"`,
    `  short_description: "${info.firstSentence}"`,
    // Codex accepts a path out of the skill only into the plugin's own assets/.
    '  icon_small: "../../assets/icon.png"',
    '  icon_large: "../../assets/icon.png"',
    `  brand_color: "${brandColor}"`,
    `  default_prompt: "Use $${info.name} to ${defaultPromptOf(info.firstSentence)}"`,
    ...(info.manualOnly ? ['policy:', '  allow_implicit_invocation: false'] : []),
    '',
  ].join('\n');
}

function checkOpenAiYaml(
  dir: string,
  info: SkillInfo,
  title: string,
  brandColor: string,
  root: string,
  report: Report,
): void {
  const path = join(dir, 'agents', 'openai.yaml');
  if (!existsSync(path)) return;
  const expected = openAiYamlOf(info, title, brandColor);
  if (readFileSync(path, 'utf8') !== expected) {
    report.add(
      'SKILL_OPENAI_YAML',
      relative(root, path),
      1,
      "openai.yaml doesn't match the skill.",
      `Make it exactly:\n${expected}`,
    );
  }
}

function checkSections(
  dir: string,
  name: string,
  root: string,
  report: Report,
  tools: ServerTools | null,
  skills: Set<string>,
  plugin: string,
): void {
  const path = join(dir, 'SKILL.md');
  const file = relative(root, path);
  const text = readFileSync(path, 'utf8');
  const doc = parseMarkdown(path, text);
  // SKILL_TITLE pins the H1 exactly, and a router's title is the display name.
  checkMarkdown(doc, text, root, report, { skipH1Case: true });
  if (doc.lines.length > 200) {
    report.add(
      'SKILL_LENGTH',
      file,
      201,
      `SKILL.md has ${doc.lines.length} lines.`,
      'Move detail into references/ to stay at 200 or fewer.',
    );
  }
  const reply = replyMachinery(doc);
  if (reply) {
    report.add(
      'REPLY_MACHINERY',
      file,
      reply.line,
      `The Reply opens with a ${reply.kind}, \`${reply.token}\`, before saying what happened.`,
      `Open the Reply with the outcome in one plain sentence; move the ${reply.kind} into the details.`,
    );
  }
  const prefix = skillPrefixOf(plugin);
  const title = skillTitleOf(name, prefix);
  const h1 = doc.headings.find((h) => h.level === 1);
  if (h1 && !titleMatches(h1.text, title)) {
    report.add('SKILL_TITLE', file, h1.line, `H1 is "${h1.text}".`, `Make it "# ${title}".`);
  }
  const support = supportFiles(dir);
  for (const f of support) {
    if (!text.includes(f)) {
      report.add(
        'SKILL_REFERENCES',
        file,
        undefined,
        f + ' is not referenced from SKILL.md.',
        'Reference the supporting file where it helps.',
      );
    }
  }
  // Read-only tools of this plugin's server that the skill names must be pre-approved.
  const own = `mcp__plugin_${plugin}_${skillPrefixOf(plugin)}__`;
  const allowed = new Set(
    [...text.matchAll(/^ {2}- (mcp__\S+)\s*$/gm)].map((m) => m[1] ?? '').filter(Boolean),
  );
  const unlisted = new Map<string, number>();
  doc.lines.forEach((line, i) => {
    if (doc.inCode[i]) return;
    const words = stepWords(line);
    if (words > LONG_STEP_WORDS) {
      report.add(
        'SKILL_LONG_STEP',
        file,
        i + 1,
        `A step or paragraph runs to ${words} words.`,
        'Split it into short steps under a heading that names the work, or move the detail into references/.',
      );
    }
    if (/\]\(\.\.\//.test(prose(line))) {
      report.add(
        'SKILL_LINK_OUTSIDE',
        file,
        i + 1,
        'Link leaves the skill folder.',
        'Name the other skill in backticks instead of linking its files.',
      );
    }
    for (const match of line.matchAll(/`([^`]+)`/g)) {
      const token = match[1] ?? '';
      const pointer = /^([a-z0-9-]+):([a-z0-9-]+)$/.exec(token);
      if (pointer && pointer[1] === plugin && !skills.has(pointer[2] ?? '')) {
        report.add(
          'SKILL_POINTER',
          file,
          i + 1,
          `\`${token}\` isn't a skill or subagent in this plugin.`,
          'Point at a skill or subagent that exists.',
        );
      }
      if (tools?.get(token) === true && !allowed.has(own + token) && !unlisted.has(token)) {
        unlisted.set(token, i + 1);
      }
      if (TOOL_NAME.test(token) && tools && !tools.has(token)) {
        report.add(
          'SKILL_TOOL',
          file,
          i + 1,
          `\`${token}\` isn't a tool on this plugin's MCP server.`,
          'Name a tool the server has.',
        );
      }
    }
  });
  for (const [tool, line] of unlisted) {
    report.add(
      'SKILL_ALLOWED_MCP_MISSING',
      file,
      line,
      `The skill names \`${tool}\`, a read-only tool of this plugin's server, but \`allowed-tools\` doesn't list it.`,
      `Add \`${own}${tool}\` to \`allowed-tools\`.`,
    );
  }
  for (const f of support) {
    const p = join(dir, f);
    if (f.endsWith('.md')) checkSupportDoc(p, root, report);
    else checkScript(p, root, report);
  }
}

function checkSupportDoc(path: string, root: string, report: Report): void {
  const file = relative(root, path);
  const text = readFileSync(path, 'utf8');
  const doc = parseMarkdown(path, text);
  checkMarkdown(doc, text, root, report);
  if (doc.frontmatter)
    report.add(
      'REF_FRONTMATTER',
      file,
      1,
      'Reference file has frontmatter.',
      'Remove it; references are not skills.',
    );
  if (doc.lines.length > 300) {
    report.add(
      'REF_LENGTH',
      file,
      301,
      `File has ${doc.lines.length} lines.`,
      'Split it to stay at 300 or fewer.',
    );
  }
}

function checkScript(path: string, root: string, report: Report): void {
  const file = relative(root, path);
  const text = readFileSync(path, 'utf8');
  for (const match of text.matchAll(/(?:from|import\()\s*['"]([^'"]+)['"]/g)) {
    if (!(match[1] ?? '').startsWith('node:')) {
      report.add(
        'SCRIPT_IMPORT',
        file,
        undefined,
        `Imports "${match[1]}".`,
        'Use only built-in `node:` modules.',
      );
    }
  }
  if (!text.includes('--help'))
    report.add(
      'SCRIPT_HELP',
      file,
      undefined,
      'Script has no `--help`.',
      'Handle `--help` with a usage line.',
    );
  if (/\bfetch\(|node:https?|node:net/.test(text)) {
    report.add(
      'SCRIPT_NETWORK',
      file,
      undefined,
      'Script uses the network.',
      'Skill scripts work offline.',
    );
  }
}

/** Checks every skill in a plugin. Returns what the README table and other checks need. */
export function checkSkills(
  pluginDir: string,
  root: string,
  report: Report,
  tools: ServerTools | null,
  plugin: string,
  brandColor: string,
): SkillInfo[] {
  const skillsDir = join(pluginDir, 'skills');
  if (!existsSync(skillsDir)) {
    report.add(
      'PLUGIN_NO_SKILLS',
      relative(root, pluginDir),
      undefined,
      'Plugin has no skills folder.',
      'Add at least one skill.',
    );
    return [];
  }
  const names = readdirSync(skillsDir)
    .filter((n) => statSync(join(skillsDir, n)).isDirectory())
    .sort();
  const skills = new Set(names);
  // `<plugin>:<name>` can name a skill or one of the plugin's subagents.
  const agentsDir = join(pluginDir, 'agents');
  const targets = new Set(names);
  if (existsSync(agentsDir)) {
    for (const f of readdirSync(agentsDir)) if (f.endsWith('.md')) targets.add(f.slice(0, -3));
  }
  const prefix = skillPrefixOf(plugin);
  const infos: SkillInfo[] = [];
  for (const name of names) {
    const dir = join(skillsDir, name);
    const file = relative(root, join(dir, 'SKILL.md'));
    if (!isSkillName(name, prefix)) {
      report.add(
        'NAME_SKILL',
        relative(root, dir),
        undefined,
        `Skill "${name}" is not ${prefix}- then one to five words in kebab-case, at most 64 characters.`,
        `Name the job the way a user would ask for it, such as \`${prefix}-review\` or \`${prefix}-write-skill\`, or use \`${prefix}\` for the router.`,
      );
    }
    if (!existsSync(join(dir, 'SKILL.md'))) {
      report.add(
        'SKILL_MISSING',
        file,
        undefined,
        'Skill folder has no SKILL.md.',
        'Add SKILL.md or remove the folder.',
      );
      continue;
    }
    checkLayout(dir, root, report);
    const doc = parseMarkdown(join(dir, 'SKILL.md'), readFileSync(join(dir, 'SKILL.md'), 'utf8'));
    const info = checkFrontmatter(name, doc.frontmatter, file, report, tools, plugin);
    checkSections(dir, name, root, report, tools, targets, plugin);
    if (info) {
      const title = skillTitleOf(name, prefix);
      const h1 = doc.headings.find((h) => h.level === 1)?.text ?? '';
      checkOpenAiYaml(dir, info, titleMatches(h1, title) ? h1 : title, brandColor, root, report);
      infos.push(info);
    }
  }
  const hasRouter = skills.has(prefix);
  const needsRouter = names.filter((n) => n !== prefix).length >= 4;
  if (hasRouter !== needsRouter) {
    report.add(
      'SKILL_ROUTER',
      relative(root, skillsDir),
      undefined,
      needsRouter
        ? `Plugin has 4 or more skills but no \`${prefix}\` router.`
        : `Plugin has a \`${prefix}\` router but fewer than 4 other skills.`,
      needsRouter ? `Add \`skills/${prefix}\`.` : `Remove \`skills/${prefix}\`.`,
    );
  }
  checkRepeatedText(skillsDir, names, root, report);
  checkInvokeWords(pluginDir, skillsDir, names, root, report);
  checkOverlap(skillsDir, names, root, report);
  checkShape(
    skillsDir,
    names.filter((n) => n !== prefix && existsSync(join(skillsDir, n, 'SKILL.md'))),
    root,
    report,
  );
  return infos;
}

/**
 * An H1 that is the expected title, or the same words with one written as an all-caps acronym
 * (`# QA` for a skill named `notes-qa`).
 */
export function titleMatches(h1: string, title: string): boolean {
  if (h1 === title) return true;
  const a = h1.split(' ');
  const b = title.split(' ');
  return (
    a.length === b.length &&
    a.every((w, i) => w === b[i] || (/^[A-Z]{2,6}$/.test(w) && w === b[i]?.toUpperCase()))
  );
}

/** The sections every task skill carries, from the skill skeleton in the house style. */
const SHAPE = ['Red flags', 'Rationalizations', 'Done when'];

/**
 * A plugin's task skills share one skeleton: Red flags, a Rationalizations table and a Done when
 * checklist. Advisory: a skill with too little evidence for Red flags may leave them out on purpose.
 */
function checkShape(skillsDir: string, names: string[], root: string, report: Report): void {
  const shapes = names.map((name) => {
    const path = join(skillsDir, name, 'SKILL.md');
    const doc = parseMarkdown(path, readFileSync(path, 'utf8'));
    const h2 = doc.headings.filter((h) => h.level === 2);
    const body = (title: string) => {
      const at = h2.findIndex((h) => h.text === title);
      if (at < 0) return null;
      const end = h2[at + 1]?.line ?? doc.lines.length + 1;
      return doc.lines.slice(h2[at]?.line ?? 0, end - 1);
    };
    const done = body('Done when');
    const table = body('Rationalizations');
    return {
      file: relativePosix(root, path),
      has: SHAPE.filter((t) => h2.some((h) => h.text === t)),
      checklist: done !== null && done.some((l) => /^- \[[ x]\] /.test(l)),
      twoColumns: table === null || table.some((l) => /^\|[^|]+\|[^|]+\|$/.test(l.trim())),
    };
  });
  const wanted = SHAPE.filter((t) => shapes.some((s) => s.has.includes(t)));
  const checklists = shapes.some((s) => s.checklist);
  for (const s of shapes) {
    const missing = wanted.filter((t) => !s.has.includes(t));
    if (missing.length > 0)
      report.add(
        'SKILL_SHAPE',
        s.file,
        undefined,
        `The plugin's other skills carry ${missing.map((m) => `## ${m}`).join(', ')}; this one doesn't.`,
        'Give every task skill the same skeleton: Steps, its own sections, Red flags, Rationalizations, the Resolve section, then a Done when checklist.',
      );
    else if (checklists && s.has.includes('Done when') && !s.checklist)
      report.add(
        'SKILL_SHAPE',
        s.file,
        undefined,
        "Done when isn't a `- [ ]` checklist like the plugin's other skills.",
        'Write each condition as a `- [ ]` item the agent ticks before it reports.',
      );
    else if (!s.twoColumns)
      report.add(
        'SKILL_SHAPE',
        s.file,
        undefined,
        "Rationalizations isn't a two-column table.",
        "Use `| What the agent tells itself | What's true |` with one row each.",
      );
  }
}

/** The headings a skill page carries, exactly and in order. */
export const SKILL_PAGE = ['What it does', 'When to reach for it', "It's working if"];

/**
 * `docs/skills/<skill>.md`: when a repo keeps skill pages, it keeps one for every skill of every
 * plugin it holds, none for anything else, and each with exactly the three headings.
 */
export function checkSkillDocs(root: string, report: Report): void {
  const dir = join(root, 'docs', 'skills');
  if (!existsSync(dir)) return;
  const plugins = join(root, 'plugins');
  const skills = new Set<string>();
  if (existsSync(plugins))
    for (const p of readdirSync(plugins)) {
      const d = join(plugins, p, 'skills');
      if (!existsSync(d)) continue;
      for (const n of readdirSync(d)) if (existsSync(join(d, n, 'SKILL.md'))) skills.add(n);
    }
  // Skills that live somewhere other than plugins/ aren't this rule's to judge.
  if (skills.size === 0) return;
  const pages = readdirSync(dir).filter((f) => f.endsWith('.md'));
  for (const name of [...skills].sort())
    if (!pages.includes(`${name}.md`))
      report.add(
        'SKILL_DOCS',
        `docs/skills/${name}.md`,
        undefined,
        `docs/skills/ has no page for ${name}.`,
        `Add it with ${SKILL_PAGE.map((h) => `## ${h}`).join(', ')}.`,
      );
  for (const page of pages.sort()) {
    const file = `docs/skills/${page}`;
    if (!skills.has(page.slice(0, -3))) {
      report.add(
        'SKILL_DOCS',
        file,
        undefined,
        `No skill is named ${page.slice(0, -3)}.`,
        'Rename the page to its skill, or delete it.',
      );
      continue;
    }
    const doc = parseMarkdown(join(dir, page), readFileSync(join(dir, page), 'utf8'));
    const h2 = doc.headings.filter((h) => h.level === 2).map((h) => h.text);
    const deeper = doc.headings.some((h) => h.level > 2);
    if (h2.join('\n') !== SKILL_PAGE.join('\n') || deeper)
      report.add(
        'SKILL_DOCS',
        file,
        undefined,
        `The page's headings are ${h2.map((h) => `"${h}"`).join(', ') || 'none'}.`,
        `Use exactly ${SKILL_PAGE.map((h) => `## ${h}`).join(', ')}, in that order.`,
      );
  }
}

/**
 * Words an agent reads when a skill starts: its SKILL.md and each plugin guide it names, in
 * `references/` (or `server/data/` while a plugin keeps the pre-2.27.0 layout). A link into the
 * skill's own `references/` is read on demand, so it doesn't count.
 * The most one run of the skill can read; past the line, move detail to a reference read on demand.
 */
const INVOKE_WORDS = 4000;

function checkInvokeWords(
  pluginDir: string,
  skillsDir: string,
  names: string[],
  root: string,
  report: Report,
): void {
  const words = (text: string) => text.split(/\s+/).filter(Boolean).length;
  for (const name of names) {
    const path = join(skillsDir, name, 'SKILL.md');
    if (!existsSync(path)) continue;
    const text = readFileSync(path, 'utf8');
    const named = [
      ...text.matchAll(
        /(?<!\]\()(?<![\w/-])(?:\.\.\/\.\.\/)?((?:references|server\/data)\/[\w.-]+\.md)/g,
      ),
    ].map((m) => m[1] ?? '');
    const guides = [...new Set(named)].filter((guide) => existsSync(join(pluginDir, guide)));
    let total = words(text);
    for (const guide of guides) total += words(readFileSync(join(pluginDir, guide), 'utf8'));
    if (total > INVOKE_WORDS)
      report.add(
        'SKILL_INVOKE_WORDS',
        relative(root, path),
        undefined,
        `Starting this skill reads ${total} words, its SKILL.md and the ${guides.length} guides it names, past ${INVOKE_WORDS}.`,
        'Move detail the skill needs only sometimes into a reference it reads when that case comes up.',
      );
  }
}

/** A step or paragraph longer than this many words is several steps, or detail for a reference. */
const LONG_STEP_WORDS = 120;
/** A line at least this many words long that two skills both carry is one block said twice. */
const REPEATED_LINE_WORDS = 12;

/** The words in a prose line or list item, leaving out headings, tables and blank lines. */
function stepWords(line: string): number {
  if (/^\s*$|^#{1,6} |^\|/.test(line)) return 0;
  return prose(line)
    .replace(/^\s*(- |\d+\. )/, '')
    .split(/\s+/)
    .filter(Boolean).length;
}

/**
 * Flags a long line that two or more of a plugin's skills share word for word, such as the same
 * failure list pasted into every skill: a block said once in a file they all point to, or in the one
 * skill that owns it, can't drift apart.
 */
function checkRepeatedText(skillsDir: string, names: string[], root: string, report: Report): void {
  const firstSeen = new Map<string, string>();
  for (const name of names) {
    const path = join(skillsDir, name, 'SKILL.md');
    if (!existsSync(path)) continue;
    const doc = parseMarkdown(path, readFileSync(path, 'utf8'));
    const seenHere = new Set<string>();
    doc.lines.forEach((line, i) => {
      if (doc.inCode[i] || stepWords(line) < REPEATED_LINE_WORDS) return;
      // A pointer to the plugin root or a shared file is meant to be in every skill that needs it: a
      // plugin-level guide in references/, never a skill's own references/.
      if (/plugin root|CLAUDE_PLUGIN_ROOT|server\/data\//.test(line)) return;
      if (
        [...line.matchAll(/references\/([\w.-]+\.md)/g)].some((m) =>
          existsSync(join(dirname(skillsDir), 'references', m[1] ?? '')),
        )
      )
        return;
      const key = line.replace(/^\s*(- |\d+\. )/, '').trim();
      if (seenHere.has(key)) return;
      seenHere.add(key);
      const other = firstSeen.get(key);
      if (other === undefined) {
        firstSeen.set(key, name);
        return;
      }
      report.add(
        'SKILL_REPEATED_TEXT',
        relative(root, path),
        i + 1,
        `This line is also in \`${other}\`.`,
        "Say it once: in a guide under the plugin's references/ that both skills point to, or in the skill that owns it.",
      );
    });
  }
}

const OVERLAP_STOP = new Set(
  'a an and are as at be by can do does for from get i in into is it its me my of on or our so the this that to up use used uses we what when where which why with without not user users here there now'.split(
    ' ',
  ),
);
/** Above every pair of skills in the fleet when it was added (2.27.0): 0.38 and 0.59. */
const OVERLAP_DESCRIPTION = 0.6;
const OVERLAP_TEXT = 0.75;

function overlapWords(text: string): string[] {
  return (text.toLowerCase().match(/[a-z][a-z']*/g) ?? [])
    .filter((w) => !OVERLAP_STOP.has(w))
    .map((w) =>
      w
        .replace(/'s$/, '')
        .replace(/(?<=..)(ies)$/, 'y')
        .replace(/(?<=...)(ing|ed|es|s)$/, '')
        .replace(/(?<=...)e$/, ''),
    );
}

/** Cosine similarity of every pair of texts as TF-IDF vectors, by index. */
function pairSimilarity(texts: string[]): number[][] {
  const tokens = texts.map(overlapWords);
  const df = new Map<string, number>();
  for (const list of tokens) for (const w of new Set(list)) df.set(w, (df.get(w) ?? 0) + 1);
  const idf = (w: string) => Math.log((1 + texts.length) / (1 + (df.get(w) ?? 0))) + 1;
  const vectors = tokens.map((list) => {
    const v = new Map<string, number>();
    for (const w of list) v.set(w, (v.get(w) ?? 0) + 1);
    for (const [w, tf] of v) v.set(w, tf * idf(w));
    return v;
  });
  const norm = (v: Map<string, number>) =>
    Math.sqrt([...v.values()].reduce((sum, x) => sum + x * x, 0)) || 1;
  return vectors.map((a) =>
    vectors.map((b) => {
      let dot = 0;
      for (const [w, x] of a) dot += x * (b.get(w) ?? 0);
      return dot / (norm(a) * norm(b));
    }),
  );
}

/**
 * Flags two skills whose descriptions, or whole pages, say nearly the same thing in the same words:
 * one request would start either, and the two drift apart. Word overlap only, so it catches a copied
 * or renamed skill, not two skills that do one job in different words; a review compares each pair's
 * job for that.
 */
function checkOverlap(skillsDir: string, names: string[], root: string, report: Report): void {
  const parts = names.flatMap((name) => {
    const path = join(skillsDir, name, 'SKILL.md');
    if (!existsSync(path)) return [];
    const md = readFileSync(path, 'utf8').replaceAll('\r\n', '\n');
    const [, head = '', body = md] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(md) ?? [];
    const description = (/^description: *"?(.+?)"?$/m.exec(head)?.[1] ?? '').replace(
      /Not for [^.]*\./g,
      '',
    );
    const page = body
      .replace(/```[\s\S]*?```/g, '')
      .split(/^## /m)
      .filter((section) => !/^(Red flags|Rationalizations|Done when)/.test(section))
      .join('\n')
      .replace(/`[^`]*`/g, ' ');
    const words = name.replace(/^[^-]+-/, '').replace(/-/g, ' ');
    return [
      {
        name,
        path,
        description: `${words} ${description}`,
        text: `${words} ${description}\n${page}`,
      },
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
        'SKILL_OVERLAP',
        relative(root, b.path),
        undefined,
        `\`${b.name}\` and \`${a.name}\` say nearly the same thing (description ${d.toFixed(2)}, page ${t.toFixed(2)}).`,
        'Merge them into one skill, or give each a job the other leaves alone and say so in its Not for.',
      );
    }
}

// Commands a reply might open with. Lowercase and case-sensitive, so a sentence that starts with a
// capital never matches; product names that are also commands stay out.
const REPLY_COMMANDS = new Set([
  'git',
  'gh',
  'npm',
  'npx',
  'pnpm',
  'yarn',
  'bun',
  'bunx',
  'node',
  'deno',
  'sh',
  'bash',
  'zsh',
  'curl',
  'wget',
  'python',
  'python3',
  'uv',
  'docker',
  'brew',
]);

export type ReplyOpening = { line: number; text: string; kind: string; token: string };

/**
 * The first line of a skill's `## Reply` (or `## Reply format`) section when it opens with
 * machinery: a file path, a tool name, a command or a PR or issue number. Null when the section
 * opens with a plain sentence, or the skill has no such section. A section that starts with a code
 * fence is read from the first line inside it.
 */
export function replyMachinery(doc: MarkdownDoc): ReplyOpening | null {
  const at = doc.headings.findIndex(
    (h) => (h.level === 2 || h.level === 3) && /^reply(?: format)?$/i.test(h.text.trim()),
  );
  const heading = doc.headings[at];
  if (!heading) return null;
  const end = doc.headings[at + 1]?.line ?? doc.lines.length + 1;
  for (let i = heading.line; i < end - 1; i++) {
    const raw = doc.lines[i] ?? '';
    if (/^\s*(```|~~~)/.test(raw) || raw.trim() === '') continue;
    const kind = replyOpensWith(raw);
    return kind ? { line: i + 1, text: raw.trim(), ...kind } : null;
  }
  return null;
}

function replyOpensWith(raw: string): { kind: string; token: string } | null {
  let s = raw.trim();
  // Quotes and list markers, in any mix, then bold or italic markers.
  for (let before = ''; before !== s; ) {
    before = s;
    s = s.replace(/^>\s*/, '').replace(/^(?:[-*+]|\d+[.)])\s+/, '');
  }
  s = s.replace(/^(?:\*\*|__|\*|_)+/, '');
  const ticked = /^`([^`]+)`/.exec(s)?.[1];
  if (ticked && (/^mcp__\w+/.test(ticked) || /^[a-z][a-z0-9]*(?:_[a-z0-9]+)+$/.test(ticked)))
    return { kind: 'tool name', token: ticked };
  const plain = s.replace(/`/g, '').replace(/^(?:\*\*|__)+/, '');
  if (/^\$ \S/.test(plain)) return { kind: 'command', token: plain.slice(2).split(/\s+/)[0] ?? '' };
  const pr = /^(?:(?:PR|pull request)\s*#?\d+|issue\s*#\d+|#\d+)\b/i.exec(plain)?.[0];
  if (pr) return { kind: 'PR number', token: pr };
  const first = (plain.split(/\s+/)[0] ?? '').replace(/[.,:;!?)]+$/, '');
  // A host's slash command, such as `/plugin install`, is a command too.
  if (
    (REPLY_COMMANDS.has(first) && (ticked !== undefined || /^\S+\s+\S/.test(plain))) ||
    /^\/[a-z][\w:-]*$/.test(first)
  )
    return { kind: 'command', token: first };
  if (
    !/^[a-z][a-z0-9+.-]*:\/\//i.test(first) &&
    (/^(?:\.{1,2}\/|~\/|\/)\S/.test(first) ||
      /^[^/\s]*\/\S*\.[A-Za-z][A-Za-z0-9]{0,5}$/.test(first))
  )
    return { kind: 'file path', token: first };
  return null;
}
