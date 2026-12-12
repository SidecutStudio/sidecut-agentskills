import { spawnSync } from 'node:child_process';
import { homedir, hostname } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';

// The hook that keeps this plugin's subagents out of the user's own Codex and Claude Code config.
const HOOK = join(
  import.meta.dirname,
  '../plugins/sidecut-agentskills/hooks/pre-tool-use-host-home.mjs',
);
const REVIEWER = 'sidecut-agentskills:reviewer';

function decide(input: Record<string, unknown>): string | undefined {
  const env = { ...process.env };
  delete env.CODEX_HOME;
  delete env.CLAUDE_CONFIG_DIR;
  const run = spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify(input),
    env,
    encoding: 'utf8',
  });
  expect(run.status).toBe(0);
  if (run.stdout.trim() === '') return undefined;
  const out = JSON.parse(run.stdout).hookSpecificOutput;
  expect(out.hookEventName).toBe('PreToolUse');
  expect(out.permissionDecisionReason).toMatch(/throwaway/);
  return out.permissionDecision;
}

const bash = (command: string, agent_type: string | undefined = REVIEWER) => ({
  agent_type,
  tool_name: 'Bash',
  tool_input: { command },
});

const powershell = (command: string) => ({
  agent_type: REVIEWER,
  tool_name: 'PowerShell',
  tool_input: { command },
});

test('a PowerShell $env: assignment still has its value checked, and sets nothing in sh', () => {
  const auth = join(homedir(), '.codex', 'auth.json');
  for (const command of [
    `$env:X = Get-Content ${auth}`,
    `$env:X = (Get-Content ${auth})`,
    `$env:X=${auth}`,
  ])
    expect(decide(powershell(command)), command).toBe('deny');
  // In sh, $env is empty: the line sets no throwaway home, and codex runs with the user's own.
  expect(decide(bash('$env:CODEX_HOME=/tmp/x; codex mcp list'))).toBe('deny');
  expect(decide(powershell('$env:CODEX_HOME = "/tmp/x"; codex mcp list'))).toBeUndefined();
  // The value runs before the variable is set: codex here still runs with the user's own config.
  expect(decide(powershell('$env:CODEX_HOME = codex mcp list; $env:CODEX_HOME'))).toBe('deny');
  // A pipe or chain runs before the variable is set, too.
  for (const glue of ['|', '&&', '||'])
    expect(decide(powershell(`$env:CODEX_HOME = "/tmp/x" ${glue} codex mcp list`)), glue).toBe(
      'deny',
    );
  // In PowerShell a backtick escapes a character or continues a line; it runs nothing.
  expect(
    decide(powershell('$env:CODEX_HOME = "/tmp/x"\nWrite-Host `\n  start\ncodex exec `\n  hi')),
  ).toBeUndefined();
  expect(decide(powershell('Write-Host "run `"codex`" now"'))).toBeUndefined();
  for (const command of [
    '$env:CODEX_HOME = "/tmp/x" `\n| codex mcp list',
    '$env:CODEX_HOME = "/tmp/x"\n| codex mcp list',
    '$env:CODEX_HOME = "/tmp/x;" | codex mcp list',
    "# don't\n$(codex mcp list)",
    '$out = codex mcp list',
    '$out = (codex mcp list) -join ","',
  ])
    expect(decide(powershell(command)), command).toBe('deny');
  // PowerShell's & calls a command and keeps the variable set before it.
  expect(decide(powershell('$env:CODEX_HOME = "/tmp/x"; & codex mcp list'))).toBeUndefined();
  expect(decide(powershell('$tools = 3; Write-Host $tools'))).toBeUndefined();
  // In sh a trailing backtick isn't a line continuation.
  expect(decide(bash('export CODEX_HOME=`mktemp -d`; codex mcp list'))).toBeUndefined();
  // A redirection isn't a separator: the export still reaches codex.
  expect(decide(bash('export CODEX_HOME=/tmp/x >/dev/null 2>&1; codex mcp list'))).toBeUndefined();
});

test('pwsh and cmd scripts are followed in every spelling, without tripping on their own flags', () => {
  for (const command of [
    'pwsh -ec ZQBjAGgAbwA=',
    'pwsh -en ZQBjAGgAbwA=',
    'pwsh /enc ZQBjAGgAbwA=',
    'pwsh --encodedcommand ZQBjAGgAbwA=',
    'powershell -ec ZQBjAGgAbwA=',
    'pwsh -co "codex mcp list"',
    'pwsh -Comm "codex mcp list"',
    'pwsh /command "codex mcp list"',
    'pwsh --command "codex mcp list"',
    'powershell "codex mcp list"',
    'cmd /r codex mcp list',
    'cmd /c"codex mcp list"',
    'cmd /d/c codex mcp list',
    "cmd '//c' codex mcp list",
    'cmd /v:on/c codex mcp list',
    'cmd codex mcp list',
    'pwsh \u2013c "codex mcp list"',
    'pwsh -NoProfile \u2013ec ZQBjAGgAbwA=',
    'powershell \u2014Command "codex mcp list"',
    "powershell 'codex mcp list #' -c x",
    'powershell codex mcp list -c model=x',
    'echo `codex mcp list`',
    'pwsh -ExecutionPolicy Bypass -Command "codex mcp list"',
    'powershell -ExecutionPolicy Bypass -c "codex mcp list"',
    'pwsh -ep bypass -c "codex mcp list"',
    'pwsh -NoProfile -WorkingDirectory C:\\x -Command "codex mcp list"',
    'powershell -WindowStyle Hidden -Command "codex mcp list"',
    'powershell -ExecutionPolicy Bypass -EncodedCommand ZQBjAGgAbwA=',
    'pwsh -ep bypass codex mcp list',
    'git commit -m "run `codex mcp list`"',
    // Quotes aren't read before looking for $(...): a stray apostrophe hides nothing.
    "# don't\necho $(codex mcp list)",
    `echo "$(echo "it's") $(codex mcp list)"`,
    "cat <<EOF\nit's\n$(codex mcp list)\nEOF",
    `echo "<<'X'"\necho $(codex mcp list)\nX`,
    // An export split from codex by a continued line or a quoted ; doesn't reach it.
    'export CODEX_HOME=/tmp/x \\\n| codex mcp list',
    "export CODEX_HOME=/tmp/x';' | codex mcp list",
    'export CODEX_HOME=/tmp/x\\; | codex mcp list',
    // A switch's value isn't the script, in any spelling pwsh takes.
    'pwsh -NoProfile -wi Normal -c "codex mcp list"',
    'pwsh -NoProfile -wo C:\\Windows -c "codex mcp list"',
    'pwsh -NoProfile -ou Text -c "codex mcp list"',
    // Parentheses inside $(...) don't hide what it runs.
    "tools=$(codex mcp list --json | jq -r '.[] | select(.enabled) | .name')",
    'echo $(codex mcp list $(true))',
    'cat <(codex mcp list)',
  ])
    expect(decide(bash(command)), command).toBe('deny');
  for (const command of [
    'cmd /c node -e "console.log(1)"',
    'cmd //c grep -e foo src',
    'pwsh -c node -e 1',
    'pwsh -c "npm test"',
    'pwsh -NoProfile -File build.ps1 -en prod',
    'pwsh -NoProfile -ExecutionPolicy Bypass -File build.ps1',
  ])
    expect(decide(bash(command)), command).toBeUndefined();
});

test.each([
  ['codex mcp list'],
  ['codex mcp get builder'],
  ['claude mcp list'],
  ['npm run check && npx -y @openai/codex mcp list'],
  ['CODEX_HOME=~/.codex codex mcp list'],
  ['CODEX_HOME=$HOME/.codex codex plugin add x@y'],
  ['CODEX_HOME= codex mcp list'],
  ['cat ~/.codex/config.toml'],
  [`cat ${homedir()}/.claude.json`],
  ['cd ~/.codex && ls'],
  ['cat "$HOME/.codex/config.toml"'],
  [`cat '${homedir()}/.claude.json'`],
  ['timeout 20 codex mcp list'],
  ['bash -c "codex mcp list | head"'],
  ['npx --yes codex mcp list'],
  ['nice -n 5 codex exec x'],
  ['timeout -k 5 10 codex exec x'],
  ['sudo -u me codex mcp list'],
  ["bash -lc 'codex exec hi'"],
  ['for f in a b; do codex exec $f; done'],
  ['(codex exec x)'],
  ['echo $(codex mcp list)'],
])('refuses %s from the reviewer', (command) => {
  expect(decide(bash(command))).toBe('deny');
});

test.each([
  ['CODEX_HOME=$(mktemp -d) codex mcp list'],
  ['export CODEX_HOME=/tmp/codex-test && codex plugin marketplace add /tmp/market'],
  ['env CLAUDE_CONFIG_DIR="$tmp" claude mcp list'],
  ['codex --version'],
  ['npm run check'],
  ['git log | grep codex'],
  ['grep -rn "~/.codex" plugins'],
  ['command -v codex'],
  ['export CODEX_HOME=/tmp/x && sh -c "codex mcp list"'],
  ['cat ~/.claude/plugins/cache/sidecut/sidecut-agentskills/2.11.0/server/data/house-style.md'],
])('lets %s through', (command) => {
  expect(decide(bash(command))).toBeUndefined();
});

const sub = (command: string, agent_type: string) => ({
  ...bash(command, agent_type),
  agent_id: 'a1b2',
});

test("applies to subagents (an agent_id, or one of this plugin's roles) and leaves the main session alone", () => {
  expect(decide(bash('codex mcp list', 'agentskills_reviewer'))).toBe('deny');
  expect(decide(sub('codex mcp list', 'general-purpose'))).toBe('deny');
  expect(decide(sub('codex mcp list', 'Explore'))).toBe('deny');
  expect(decide(sub('CODEX_HOME=$(mktemp -d) codex mcp list', 'general-purpose'))).toBeUndefined();
  expect(decide({ tool_name: 'Bash', tool_input: { command: 'codex mcp list' } })).toBeUndefined();
  expect(
    decide({ agent_type: '', tool_name: 'Bash', tool_input: { command: 'codex mcp list' } }),
  ).toBeUndefined();
  // A main session started with --agent carries agent_type but no agent_id.
  expect(decide(bash('claude plugin validate .', 'my-main-agent'))).toBeUndefined();
  expect(decide(bash('codex mcp list', 'general-purpose'))).toBeUndefined();
});

test("lets Claude Code's own config agents read the settings they exist to edit", () => {
  const read = {
    agent_type: 'statusline-setup',
    agent_id: 'a1b2',
    tool_name: 'Read',
    tool_input: { file_path: '~/.claude/settings.json' },
  };
  expect(decide(read)).toBeUndefined();
  expect(decide({ ...read, agent_type: 'claude-code-guide' })).toBeUndefined();
  expect(decide({ ...read, agent_type: 'general-purpose' })).toBe('deny');
});

test('resolves a relative path against the folder the call runs in', () => {
  const input = { ...bash('cat ../../.codex/auth.json'), cwd: join(homedir(), 'Developer/repo') };
  expect(decide(input)).toBe('deny');
});

test('refuses file tools pointed at a host config', () => {
  const read = (file_path: string) => ({
    agent_type: REVIEWER,
    tool_name: 'Read',
    tool_input: { file_path },
  });
  expect(decide(read('~/.codex/config.toml'))).toBe('deny');
  expect(
    decide({
      agent_type: REVIEWER,
      tool_name: 'Grep',
      tool_input: { pattern: 'token', path: join(homedir(), '.claude') },
    }),
  ).toBe('deny');
  expect(decide(read('/tmp/plugin/README.md'))).toBeUndefined();
  expect(
    decide({
      agent_type: REVIEWER,
      tool_name: 'Glob',
      tool_input: { pattern: `${homedir()}/.codex/**` },
    }),
  ).toBe('deny');
  expect(
    decide({ agent_type: REVIEWER, tool_name: 'Grep', tool_input: { pattern: '~/.codex' } }),
  ).toBeUndefined();
});

test('lets a call through when its input is not JSON', () => {
  const run = spawnSync(process.execPath, [HOOK], { input: 'not json', encoding: 'utf8' });
  expect(run.status).toBe(0);
  expect(run.stdout).toBe('');
});

test('a backslash is part of a name outside Windows, so it cannot step out of the plugins folder', () => {
  // bash reads plugins\\/..\\/ as plugins/../, which leaves the folder an installed plugin sits in.
  expect(decide(bash('cat ~/.claude/plugins\\/..\\/.credentials.json'))).toBe('deny');
});

test.runIf(process.platform === 'win32')(
  'on Windows, Git Bash paths, USERPROFILE and names Windows trims all reach the host config',
  () => {
    const home = homedir();
    const gitBash = home
      .replace(/^([A-Za-z]):/, (_, d: string) => `/${d.toLowerCase()}`)
      .replaceAll('\\', '/');
    expect(decide(bash(`cat ${gitBash}/.claude/.credentials.json`))).toBe('deny');
    expect(decide(bash('cat "$USERPROFILE/.claude/.credentials.json"'))).toBe('deny');
    const read = (file_path: string) => ({
      agent_type: REVIEWER,
      tool_name: 'Read',
      tool_input: { file_path },
    });
    expect(decide(read(`${gitBash}/.claude/.credentials.json`))).toBe('deny');
    expect(decide(read(join(home, '.claude.', '.credentials.json')))).toBe('deny');
    expect(decide(read(`${join(home, '.claude.json')}::$DATA`))).toBe('deny');
    const drive = home.slice(0, 1);
    const rest = home.slice(2).replaceAll('\\', '/');
    for (const root of [
      `//?/${drive}:`,
      `\\\\?\\${drive}:`,
      `//localhost/${drive}$`,
      `//127.0.0.1/${drive}$`,
      `/proc/cygdrive/${drive.toLowerCase()}`,
    ])
      expect(decide(read(`${root}${rest}/.claude.json`)), root).toBe('deny');
    expect(decide(bash(`CLAUDE_CONFIG_DIR=//?/${drive}:${rest} claude mcp list`))).toBe('deny');
    const powershell = (command: string) => ({
      agent_type: REVIEWER,
      tool_name: 'PowerShell',
      tool_input: { command },
    });
    expect(decide(powershell('Get-Content $env:USERPROFILE\\.claude\\.credentials.json'))).toBe(
      'deny',
    );
    expect(decide(powershell('Get-Content "${env:USERPROFILE}\\.claude.json"'))).toBe('deny');
    expect(decide(read(join(home, '.claude', 'plugins', 'cache', 'README.md')))).toBeUndefined();
  },
);

test.runIf(process.platform === 'win32')(
  'on Windows, any spelling of codex or claude, Windows shells and PowerShell paths reach the guard',
  () => {
    for (const command of [
      'codex.cmd mcp list',
      'claude.exe mcp list',
      'Codex mcp list',
      'npx.cmd codex mcp list',
      'cmd /c codex mcp list',
      'cmd //c codex mcp list',
      'pwsh -c "codex mcp list"',
      'powershell -Command "codex mcp list"',
      'pwsh -EncodedCommand ZQBjAGgAbwA=',
      'Get-Content $home\\.claude.json',
      'Get-Content ${Home}/.claude/.credentials.json',
      `Get-Content -LiteralPath:${join(homedir(), '.claude.json')}`,
      'cmd /c type %USERPROFILE%\\.claude.json',
    ])
      expect(decide(bash(command)), command).toBe('deny');
    const home = homedir();
    const rest = home.slice(2);
    const read = (file_path: string) => ({
      agent_type: REVIEWER,
      tool_name: 'Read',
      tool_input: { file_path },
    });
    for (const root of [`\\\\?\\UNC\\localhost\\${home[0]}$`, `\\\\${hostname()}\\${home[0]}$`])
      expect(decide(read(`${root}${rest}\\.claude.json`)), root).toBe('deny');
    // A throwaway home set the PowerShell way passes, as the Bash way does.
    expect(decide(powershell('$env:CODEX_HOME = "C:\\tmp\\x"; codex mcp list'))).toBeUndefined();
    expect(decide(bash('cmd /c dir C:\\dev'))).toBeUndefined();
  },
);
