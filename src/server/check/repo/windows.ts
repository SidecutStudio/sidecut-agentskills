// Traps that break a plugin, or its tests, on native Windows with Git for Windows: an MCP server
// started through a POSIX shell, a launcher that splits "$0" on "/", and tests that move the home
// folder or PATH the POSIX way only.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Report } from '../core/report.ts';
import { repoFiles } from '../docs/docs.ts';
import { codeFiles, isTest, stripComments } from './test-git-env.ts';

/** Commands a host starts directly, with no shell, that exist only on macOS and Linux. */
const POSIX_SHELLS = /^(?:\/(?:usr\/)?bin\/)?(?:sh|bash|zsh|dash|env)$/;

function lineOf(text: string, index: number): number {
  return text.slice(0, index).split('\n').length;
}

function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return undefined;
  }
}

/** An MCP server a host starts through a POSIX shell, or as a shell script, which Windows can't run. */
function checkMcpCommands(root: string, report: Report): void {
  const files = repoFiles(root).filter((f) => /(?:^|\/)\.?mcp\.json$/.test(f));
  for (const file of files) {
    const servers = (readJson(join(root, file)) as { mcpServers?: unknown } | undefined)
      ?.mcpServers;
    if (!servers || typeof servers !== 'object') continue;
    for (const [name, server] of Object.entries(servers as Record<string, unknown>)) {
      const command = (server as { command?: unknown })?.command;
      if (typeof command !== 'string') continue;
      const script = /\.(?:sh|bash)$/.test(command);
      if (!POSIX_SHELLS.test(command) && !script) continue;
      report.add(
        'WINDOWS_MCP_SHELL',
        file,
        undefined,
        `Server "${name}" starts with \`${command}\`. A host starts an MCP server directly, with no shell, and Windows has no ${script ? 'way to run a shell script that way' : command}, so the server never connects there.`,
        'Start the server with `node` (or the runtime itself) as the template does, and do any setup it needs in that program.',
      );
    }
  }
}

/** `$0` cut at its last or first `/`, which keeps the whole path when Windows starts it with backslashes. */
const SPLITS_DOLLAR0 = /\$\{0%%?[^}]*\/[^}]*\}/;
/** Turning a launcher's backslashes into slashes first, or also cutting at `\\`, makes the cut safe. */
const NORMALIZES = /tr\s+['"]?\\\\+['"]?\s+['"]?\/|\$\{0\/\/\\\\+\/\/\}|\$\{0%%?\\\\/;

function shellScripts(root: string): string[] {
  return repoFiles(root).filter((file) => {
    if (file.split('/').some((p) => p === 'node_modules' || p === '.git')) return false;
    if (/\.(?:sh|bash)$/.test(file)) return true;
    if (/\.[\w]+$/.test(file)) return false;
    const path = join(root, file);
    if (!existsSync(path)) return false;
    const head = readFileSync(path, 'utf8').slice(0, 64);
    return /^#!\s*\S*\/(?:env\s+)?(?:sh|bash|dash|zsh)\b/.test(head);
  });
}

/** A shell launcher that finds its folder by cutting "$0" at "/". */
function checkDollar0(root: string, report: Report): void {
  for (const file of shellScripts(root)) {
    const text = readFileSync(join(root, file), 'utf8');
    const at = SPLITS_DOLLAR0.exec(text);
    if (!at || NORMALIZES.test(text)) continue;
    report.add(
      'WINDOWS_DOLLAR0',
      file,
      lineOf(text, at.index),
      `\`${at[0]}\` cuts the script's own path at "/". Started from a Windows path written with backslashes, it has no "/", so the script looks for its files in the wrong place.`,
      `Use \`"$(dirname "$0")"\`, which reads either slash, or turn backslashes into slashes first: \`self=$(printf '%s' "$0" | tr '\\\\' '/')\`.`,
    );
  }
}

/** Setting HOME for code under test, in any of the shapes tests use. */
const SETS_HOME =
  /(?<![\w$])HOME\s*:|stubEnv\(\s*['"`]HOME['"`]|env(?:\.HOME|\[\s*['"`]HOME['"`]\s*\])\s*=(?!=)/;
/** Code that starts a process or changes this one's environment, where HOME takes effect. */
const USES_ENV =
  /\b(?:spawn|spawnSync|exec|execSync|execFile|execFileSync|fork|execa|execaSync)\(|\bBun\.spawn|stubEnv\(|process\.env(?:\.\w+|\[[^\]]+\])\s*=(?!=)/;
/** A PATH built with ":" between folders. */
const COLON_PATH =
  /\bPATH\s*[:=]\s*`[^`\n]*\}:\$\{[^`\n]*`|['"`]:['"`]\s*\+\s*process\.env\.PATH|process\.env\.PATH\s*\+\s*['"`]:/;

/** Tests that move the home folder or PATH only the POSIX way. */
function checkTestEnv(root: string, report: Report): void {
  for (const file of codeFiles(root)) {
    const text = stripComments(readFileSync(join(root, file), 'utf8'));
    if (isTest(file)) {
      const home = SETS_HOME.exec(text);
      if (home && USES_ENV.test(text) && !text.includes('USERPROFILE'))
        report.add(
          'WINDOWS_TEST_HOME',
          file,
          lineOf(text, home.index),
          "This test sets HOME but not USERPROFILE. On Windows, Node's os.homedir() reads USERPROFILE, so the code under test writes into the real home folder and tests leak state into each other.",
          'Set USERPROFILE to the same folder wherever HOME is set, for example with a helper that returns both.',
        );
    }
    const path = COLON_PATH.exec(text);
    if (path)
      report.add(
        'WINDOWS_PATH_JOIN',
        file,
        lineOf(text, path.index),
        'PATH is joined with ":". Windows separates PATH entries with ";", and ":" also appears in every drive letter, so the folders added here are lost.',
        "Join with `delimiter` from 'node:path'.",
      );
  }
}

/** Reports the native-Windows traps above. */
export function checkWindows(root: string, report: Report): void {
  checkMcpCommands(root, report);
  checkDollar0(root, report);
  checkTestEnv(root, report);
}
