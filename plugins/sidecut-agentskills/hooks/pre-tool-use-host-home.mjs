// Keeps subagents, such as the reviewer this plugin's skills start, out of the user's own host
// config. Their `codex` and `claude` commands must name a throwaway home (CODEX_HOME,
// CLAUDE_CONFIG_DIR) in the command itself, and they never read ~/.codex, ~/.claude or
// ~/.claude.json directly. Those hold sign-ins and MCP settings, and `codex mcp list` /
// `codex mcp get` print the tokens in them. Since 2.27.0 the reviewer starts as a general
// subagent, so a call counts as a subagent's when it carries a non-empty agent_id (Claude Code
// sends one only inside a subagent or teammate), or when its agent_type names one of this plugin's
// own roles (Codex's form). A main session started with --agent carries agent_type but no agent_id,
// and passes, as do Claude Code's own statusline-setup and claude-code-guide agents, whose job is
// the user's config. A denied call says what to run instead.
import { homedir, hostname } from 'node:os';
import { basename, isAbsolute, resolve } from 'node:path';

const HOSTS = {
  codex: { variable: 'CODEX_HOME', packages: /^(?:@openai\/)?codex(?:@|$)/ },
  claude: {
    variable: 'CLAUDE_CONFIG_DIR',
    packages: /^(?:@anthropic-ai\/claude-code|claude)(?:@|$)/,
  },
};
// Programs that run the command after them; timeout also takes a duration first.
const WRAPPERS = new Set(['env', 'exec', 'time', 'nohup', 'sudo', 'nice', 'xargs', 'timeout']);
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash']);
// Search tools whose first plain argument is a pattern, not a path being read.
const SEARCHES = new Set(['grep', 'egrep', 'rg', 'ag']);
const RUNNERS = new Set(['npx', 'bunx', 'pnpx']);
const HARMLESS = new Set(['--version', '-V', '--help', '-h']);
const ASSIGNMENT = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/s;

const unquote = (word) => word.replace(/^(['"])(.*)\1$/s, '$2');

// The user's own config folders, as the paths a command or a file tool might name. Installed
// plugin copies inside them hold no sign-ins, so reading those is fine.
function ownFolders(env) {
  const home = homedir();
  const folders = [
    resolve(home, '.codex'),
    resolve(home, '.claude'),
    resolve(home, '.claude.json'),
  ];
  for (const name of ['CODEX_HOME', 'CLAUDE_CONFIG_DIR'])
    if (env[name]) folders.push(resolve(expand(env[name], env)));
  return folders;
}

const WINDOWS = process.platform === 'win32';

function expand(value, env) {
  const home = env.HOME || homedir();
  const path = unquote(value)
    .replace(/^~(?=[\\/]|$)/, home)
    // PowerShell's names ignore case, and its $home is the home folder too.
    .replace(WINDOWS ? /\$\{HOME\}|\$HOME\b/gi : /\$\{HOME\}|\$HOME\b/g, home)
    .replace(/\$\{env:HOME\}|\$env:HOME\b/gi, home)
    .replace(/\$\{(?:env:)?USERPROFILE\}|\$(?:env:)?USERPROFILE\b/gi, env.USERPROFILE || home);
  if (!WINDOWS) return path;
  const self = new Set(['localhost', '127.0.0.1', hostname().toLowerCase()]);
  if (env.COMPUTERNAME) self.add(env.COMPUTERNAME.toLowerCase());
  const shared = /^[\\/]{2}([^\\/]+)[\\/]([A-Za-z])\$(?=[\\/]|$)/;
  const unc = path
    .replace(/%(?:USERPROFILE|HOME)%/gi, env.USERPROFILE || home)
    .replace(/^[\\/]{2}[?.][\\/]UNC[\\/]/i, '//');
  const share = shared.exec(unc);
  // A drive shared from this machine is the drive itself.
  const local = share?.[1] && self.has(share[1].toLowerCase()) ? unc.replace(shared, '$2:') : unc;
  // Other spellings Windows and Git Bash accept for a drive: \\?\C:\ and \\.\C:\, the C$ share on this
  // machine, Cygwin's /proc/cygdrive/c and /cygdrive/c, and Git Bash's /c.
  return local
    .replace(/^[\\/]{2}[?.][\\/](?=[A-Za-z]:)/, '')
    .replace(/^\/(?:proc\/)?cygdrive\/([A-Za-z])(?=\/|$)/i, '$1:')
    .replace(/^\/([A-Za-z])(?=[\\/]|$)/, '$1:');
}

// How Windows reads a path: either slash, any case, and a name's trailing dots and spaces or a
// ::$DATA stream suffix dropped. Elsewhere a backslash is part of a name, so paths stay as they are.
const comparable = (path) =>
  WINDOWS
    ? path
        .replaceAll('\\', '/')
        .replace(/::.*$/, '')
        .split('/')
        .map((name) => (/^\.+$/.test(name) ? name : name.replace(/[. ]+$/, '')))
        .join('/')
        .toLowerCase()
    : path;
const within = (path, folder) => {
  const [p, f] = [comparable(path), comparable(folder)];
  return p === f || p.startsWith(`${f}/`);
};
const inside = (path, folders) =>
  folders.some((folder) => within(path, folder)) &&
  !folders.some((folder) => within(path, `${folder}/plugins`));

// A home is throwaway when it's named, and isn't one of the user's own folders or their home itself.
function throwaway(value, env) {
  if (value === undefined) return false;
  const raw = unquote(value).trim();
  if (raw === '' || /^\$\{?(?:CODEX_HOME|CLAUDE_CONFIG_DIR)\}?$/.test(raw)) return false;
  // A value only the shell can work out, such as "$tmp" or "$(mktemp -d)", is taken as named.
  const path = expand(raw, env);
  if (!isAbsolute(path) && !path.startsWith('.')) return true;
  const full = resolve(path);
  return (
    comparable(full) !== comparable(resolve(env.HOME || homedir())) &&
    !inside(full, ownFolders(env))
  );
}

// Each simple command in a shell line, split on the operators that start a new one.
// Each command on a line, and whether a variable it sets reaches the next one: across `;` or a line
// break, and in sh `&&` or `||`; never a pipe or `&`, which sh runs in another shell, nor `&&` or `||`
// in PowerShell, which runs the right side first; and never when the command ends inside quotes or with a line continuation, where the split is unsure.
// A redirection such as 2>&1 isn't a separator.
const commands = (line, powershell) => {
  const pieces = line.split(/(\r?\n|&&|\|\||;|\||(?<![<>])&(?!>))/);
  const out = [];
  for (let at = 0; at < pieces.length; at += 2) {
    const part = pieces[at].trim();
    if (!part) continue;
    let carries = true;
    for (let next = at + 1; next < pieces.length; next += 2) {
      const reaches = powershell ? /^(?:\r?\n|;)$/ : /^(?:\r?\n|;|&&|\|\|)$/;
      // In PowerShell, & at the start of a statement calls a command; it runs nothing in the background.
      const call = powershell && pieces[next] === '&' && !pieces[next - 1].trim();
      if (!reaches.test(pieces[next]) && !call) carries = false;
      if (pieces[next + 1]?.trim()) break;
    }
    const balanced = !/['"]/.test(part.replace(/'[^']*'|"[^"]*"/g, ''));
    const continued = (powershell ? /`$/ : /\\$/).test(part);
    out.push([part, carries && balanced && !continued]);
  }
  return out;
};

// What runs inside $(...), <(...) or >(...), and in sh inside backticks. Parentheses are counted;
// quotes aren't read, so this errs toward checking, and an unclosed one runs to the end of the line.
function substitutions(line, powershell) {
  const found = [];
  for (let at = 0; at < line.length; at++) {
    if (!powershell && line[at] === '`') {
      const end = line.indexOf('`', at + 1);
      found.push(line.slice(at + 1, end < 0 ? undefined : end));
      if (end < 0) break;
      at = end;
    } else if (
      line[at + 1] === '(' &&
      (line[at] === '$' || (!powershell && /[<>]/.test(line[at])))
    ) {
      let depth = 1;
      let end = at + 2;
      for (; end < line.length && depth; end++)
        depth += line[end] === '(' ? 1 : line[end] === ')' ? -1 : 0;
      found.push(line.slice(at + 2, depth ? undefined : end - 1));
      at = end - 1;
    }
  }
  return found;
}

// Shell keywords and brackets that can come before a command without being one.
const KEYWORDS = new Set(['do', 'then', 'else', 'elif', '!', '{', '(', 'while', 'until', 'if']);
// pwsh and powershell switches that take a value, by full name and by alias.
const PS_VALUED = [
  'executionpolicy',
  'workingdirectory',
  'windowstyle',
  'outputformat',
  'inputformat',
  'configurationname',
  'configurationfile',
  'settingsfile',
  'custompipename',
  'psconsolefile',
  'version',
];
// Switches that take no value, so a prefix they share, such as -in for -Interactive, takes none.
const PS_FLAGS = [
  'interactive',
  'noninteractive',
  'noprofile',
  'nologo',
  'noexit',
  'login',
  'mta',
  'sta',
  'help',
  'sshservermode',
];
const PS_VALUE_ALIASES = new Set(['ep', 'ex', 'wd', 'w', 'o', 'of', 'if', 'v']);
// Wrapper options that take a value, such as `nice -n 5` or `sudo -u me`.
const VALUED = new Set(['-n', '-k', '-s', '-u', '-g', '-C', '--signal', '--kill-after']);

// powershell is true for a PowerShell line: the PowerShell tool, or a script pwsh -Command runs.
function problem(line, env, cwd, inherited = {}, powershell = false) {
  const exported = { ...inherited };
  const folders = ownFolders(env);
  // A command inside $(...) runs too, and in sh one inside backticks, wherever it is written: quotes
  // aren't read here, so this errs toward checking. In PowerShell a backtick only escapes.
  for (const inner of substitutions(line, powershell)) {
    const found = inner.trim() && problem(inner, env, cwd, exported, powershell);
    if (found)
      return `${found} It runs inside $(...) or backticks; to name it in text such as a commit message, write the text to a file and pass the file, as in git commit -F <file>.`;
  }
  for (const [part, carries] of commands(line, powershell)) {
    const words = (part.match(/(?:[^\s'"]+|'[^']*'|"[^"]*")+/g) ?? [])
      .map((word) => word.replace(/^\(+(?=.)/, ''))
      .filter(
        (word, at, all) => !(KEYWORDS.has(word) && all.slice(0, at).every((w) => KEYWORDS.has(w))),
      );
    const assigned = { ...exported };
    // In PowerShell, $env:NAME = value sets a variable for the commands after it, as export does,
    // and the value is itself a command that runs. In sh, $env is empty and nothing is set.
    // Any other PowerShell assignment, $name = value, also runs its value and sets nothing that counts.
    const psSet =
      powershell && /^\$(env:)?([A-Za-z_][A-Za-z0-9_]*)(?:[+-]?=(.*))?$/is.exec(words[0] ?? '');
    const psEnv =
      psSet && (psSet[3] !== undefined || /^[+-]?=/.test(words[1] ?? '')) ? psSet : undefined;
    if (psEnv) {
      const value = psEnv[3]
        ? [psEnv[3], ...words.slice(1)]
        : words
            .slice(1)
            .map((word, at) => (at === 0 ? word.replace(/^[+-]?=/, '') : word))
            .filter(Boolean);
      // The value runs before the variable is set, so it is checked without it.
      const found = problem(value.join(' '), env, cwd, exported, true);
      if (found) return found;
      if (carries && psEnv[1]) exported[psEnv[2].toUpperCase()] = unquote(value[0] ?? '');
      continue;
    }
    if (words[0] === 'export') {
      if (carries)
        for (const word of words.slice(1)) {
          const match = ASSIGNMENT.exec(word);
          if (match) exported[match[1]] = match[2];
        }
      continue;
    }
    let i = 0;
    for (; i < words.length; i++) {
      const match = ASSIGNMENT.exec(words[i]);
      if (match) assigned[match[1]] = match[2];
      else if (VALUED.has(words[i]) && i > 0) i++;
      else if (
        /^\d+(?:\.\d+)?[smhd]?$/.test(words[i]) &&
        words.slice(0, i).some((word) => WRAPPERS.has(word))
      )
        continue;
      else if (WRAPPERS.has(words[i]) || words[i].startsWith('-')) continue;
      else break;
    }
    let program = basename(unquote(words[i] ?? ''));
    // Windows finds codex.cmd for codex and ignores case in names.
    if (WINDOWS) program = program.toLowerCase().replace(/\.(?:exe|cmd|bat|com|ps1)$/, '');
    let rest = words.slice(i + 1);
    // A search pattern isn't a path; every other word may be one.
    const pattern = SEARCHES.has(program) ? rest.find((word) => !word.startsWith('-')) : undefined;
    for (const word of words) {
      if (word === pattern) continue;
      // A value after NAME= or after PowerShell's -Parameter: may be a path.
      const path = expand(word.replace(/^[^=/]*=/, '').replace(/^-[\w-]+:(?=.)/, ''), env);
      if (!isAbsolute(path) && !path.startsWith('.')) continue;
      if (inside(resolve(cwd, path), folders))
        return `\`${part}\` reads the user's own host config, which holds their sign-ins and tokens.`;
    }
    // PowerShell takes any prefix of a switch, after a dash (any Unicode dash), two dashes or /. Its
    // switches end at -Command, at -File or at the first other word, and what follows runs; an
    // encoded script can't be checked, so that is refused.
    if (program === 'pwsh' || program === 'powershell') {
      const dash = /^(?:[-\u2013\u2014\u2015]{1,2}|\/)(?=[a-z])/i;
      const name = (word) => (dash.test(word) ? word.replace(dash, '').toLowerCase() : '');
      let start = rest.length;
      for (let at = 0; at < rest.length; at++) {
        const n = name(unquote(rest[at]));
        if (n === '' || n === 'f' || ('file'.startsWith(n) && n.length > 1)) {
          start = n === '' ? at : at + 1;
          break;
        }
        if (['command', 'commandwithargs'].some((full) => full.startsWith(n)) || n === 'cwa') {
          start = at + 1;
          break;
        }
        if (n === 'ec' || (n.startsWith('e') && 'encodedcommand'.startsWith(n)))
          return `\`${part}\` runs an encoded PowerShell script, which can't be checked for the user's own host config.`;
        // A switch that takes a value, such as -ExecutionPolicy Bypass: the value isn't the script.
        if (
          PS_VALUE_ALIASES.has(n) ||
          (n.length > 1 &&
            PS_VALUED.some((full) => full.startsWith(n)) &&
            !PS_FLAGS.some((full) => full.startsWith(n)))
        )
          at++;
      }
      const script = rest.slice(start).map(unquote).join(' ');
      const found = problem(script, env, cwd, exported, true);
      if (found) return found;
      continue;
    }
    // cmd runs what follows /c, /k or /r, written with any other switches (valued ones too) before
    // it and no space after; a line with none of them is followed anyway.
    if (program === 'cmd') {
      const run = /^\/{1,2}(?:[a-z](?::[^/\s]*)?\/{1,2})*[ckr]/i;
      const words = rest.map(unquote);
      const at = words.findIndex((word) => run.test(word));
      const script =
        at >= 0
          ? [words[at].replace(run, ''), ...words.slice(at + 1)]
          : words.filter((word) => !word.startsWith('/'));
      const found = problem(script.map(unquote).filter(Boolean).join(' '), env, cwd, exported);
      if (found) return found;
      continue;
    }
    const flag = rest.findIndex((word) => /^-[a-z]*c$/.test(word));
    if (SHELLS.has(program) && flag >= 0) {
      const script = rest
        .slice(flag + 1)
        .map(unquote)
        .join(' ');
      const found = problem(script, env, cwd, exported);
      if (found) return found;
      continue;
    }
    if (RUNNERS.has(program)) {
      const at = rest.findIndex((word) => !word.startsWith('-'));
      const name = Object.keys(HOSTS).find((key) => HOSTS[key].packages.test(rest[at] ?? ''));
      if (!name) continue;
      program = name;
      rest = rest.slice(at + 1);
    }
    const host = HOSTS[program];
    if (!host) continue;
    if (rest.length > 0 && rest.every((word) => HARMLESS.has(word))) continue;
    if (!throwaway(assigned[host.variable], env))
      return `\`${part}\` runs ${program} with the user's own config. Put \`${host.variable}=<an empty folder you made>\` in front of it, in the same command.`;
  }
  return undefined;
}

// What the tool call would touch: a shell line, or a path a file tool reads.
// Claude Code's built-in agents that read the user's settings as their job.
const HOST_AGENTS = new Set(['statusline-setup', 'claude-code-guide']);
const OWN_ROLE = /^(?:sidecut-agentskills:|agentskills_)/;

function subagent(input) {
  const type = String(input.agent_type ?? '').trim();
  if (HOST_AGENTS.has(type)) return false;
  return String(input.agent_id ?? '').trim() !== '' || OWN_ROLE.test(type);
}

function check(input, env) {
  if (!subagent(input)) return undefined;
  const tool = input.tool_input ?? {};
  const cwd = input.cwd ?? process.cwd();
  if (typeof tool.command === 'string')
    return problem(tool.command, env, cwd, {}, input.tool_name === 'PowerShell');
  for (const key of ['file_path', 'path', 'pattern']) {
    if (typeof tool[key] !== 'string') continue;
    // Grep's pattern is a search, not a path; Glob's can be an absolute path.
    if (
      key === 'pattern' &&
      (input.tool_name !== 'Glob' || !/^(?:[~/\\]|[A-Za-z]:[\\/])/.test(tool[key]))
    )
      continue;
    const path = resolve(cwd, expand(tool[key], env));
    if (inside(path, ownFolders(env)))
      return `${tool[key]} is the user's own host config, which holds their sign-ins and tokens.`;
  }
  return undefined;
}

let text = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  text += chunk;
});
process.stdin.on('end', () => {
  try {
    const reason = check(JSON.parse(text), process.env);
    if (reason)
      process.stdout.write(
        JSON.stringify({
          hookSpecificOutput: {
            hookEventName: 'PreToolUse',
            permissionDecision: 'deny',
            permissionDecisionReason: `${reason} Test hosts only from throwaway folders, as codex-testing.md in agentskills-build-server describes, and never print what a host config holds.`,
          },
        }),
      );
  } catch {
    // A hook that can't read its input lets the call through.
  }
  process.exit(0);
});
