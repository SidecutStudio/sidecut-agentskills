import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, test } from 'vitest';
import { Report } from '../src/server/check/core/report.ts';
import { mergeBlocks } from '../src/server/check/core/sync.ts';
import { checkRepo } from '../src/server/check/repo/repo.ts';
import { type PluginInput, SettingsNeeded, scaffoldPlugin } from '../src/server/scaffold.ts';
import {
  DEFAULTS,
  newSettings,
  packageConfig,
  QUESTIONS,
  REPO_FILE,
  readUserSettings,
  repoSettings,
  resolveSettings,
  SETTING_ARRIVALS,
  SETTINGS_VERSION,
  userSettingsPath,
  userSettingsVersion,
  versionAfterSave,
  writeUserSettings,
} from '../src/server/settings.ts';
import { formatRepo } from './format.ts';

const repoRoot = join(import.meta.dirname, '..');
const scratch: string[] = [];
afterAll(() => {
  for (const dir of scratch) rmSync(dir, { recursive: true, force: true });
});

function temp(name: string): string {
  const dir = mkdtempSync(join(tmpdir(), `agentskills-${name}-`));
  scratch.push(dir);
  return dir;
}

/** An environment whose settings folder is empty, or holds `user` as the saved settings. */
function envWith(user?: object): NodeJS.ProcessEnv {
  const config = temp('config');
  if (user) {
    mkdirSync(join(config, 'agentskills'), { recursive: true });
    writeFileSync(join(config, 'agentskills', 'settings.json'), JSON.stringify(user));
  }
  return { ...process.env, XDG_CONFIG_HOME: config };
}

const NOTES: PluginInput = {
  id: 'notes-helper',
  description: 'Keeps short notes for you.',
  longDescription: 'A small plugin that keeps notes. It exists to test settings.',
  keywords: ['notes', 'memo', 'text'],
  date: '2026-11-21',
  checkerSource: 'file:../sidecut-agentskills',
};

const ACME = {
  org: 'acme-tools',
  authorName: 'Acme Tools',
  authorUrl: 'https://acme.example',
  homepage: 'https://acme.example',
};

function readTree(root: string, files: string[]): Map<string, string> {
  return new Map(files.map((f) => [f, readFileSync(join(root, f), 'utf8')]));
}

test('a scaffold under another owner, with no prefix and hosted CI, passes and never says Sidecut', () => {
  const out = temp('acme');
  const files = scaffoldPlugin({ ...NOTES, settings: ACME }, out, envWith());
  expect(files).toContain('.claude-plugin/marketplace.json');
  expect(files).toContain('.agents/plugins/marketplace.json');
  expect(JSON.parse(readFileSync(join(out, REPO_FILE), 'utf8'))).toEqual(ACME);
  for (const workflow of ['check.yml', 'release.yml']) {
    const runsOn = readFileSync(join(out, '.github/workflows', workflow), 'utf8')
      .split('\n')
      .filter((line) => /^\s+runs-on:/.test(line));
    expect(runsOn.length).toBeGreaterThan(0);
    for (const line of runsOn) expect(line.trim()).toBe('runs-on: ubuntu-24.04');
  }
  for (const [file, text] of readTree(
    out,
    files.filter((f) => !f.endsWith('.png')),
  )) {
    for (const [i, line] of text.split('\n').entries()) {
      // The package's own tool names, and the pin that installs them, are the tools, not the owner.
      const rest = line
        .replace(/"sidecut-agentskills": "[^"]*"/, '')
        .replace(/'sidecut-agentskills'/g, '')
        .replace(/\bsidecut-(check|icon|sync|eval)\b/g, '');
      expect(rest, `${file}:${i + 1}`).not.toMatch(/sidecut/i);
    }
  }
  writeFileSync(join(out, 'package-lock.json'), '');
  symlinkSync(join(repoRoot, 'node_modules'), join(out, 'node_modules'));
  formatRepo(out);
  const built = spawnSync(process.execPath, ['scripts/build-server.ts'], {
    cwd: out,
    encoding: 'utf8',
  });
  expect(built.status, built.stderr).toBe(0);
  const report = new Report();
  checkRepo(out, report);
  expect(report.problems).toEqual([]);
});

test("the sidecut profile writes today's Sidecut repo byte for byte, plus its answers file", () => {
  const out = temp('sidecut');
  const files = scaffoldPlugin(
    {
      id: 'sidecut-demo',
      description: 'Shows how a Sidecut plugin is put together.',
      longDescription:
        'A small example plugin with one skill and one MCP tool. It exists to test the checker.',
      keywords: ['example', 'template', 'mcp'],
      date: '2026-11-12',
      checkerSource: 'file:../sidecut-agentskills',
      settings: { profile: 'sidecut' },
    },
    out,
    envWith(),
  );
  // Hashes of the Sidecut profile's output for this input. Update the file only for a deliberate template change.
  const want = JSON.parse(
    readFileSync(join(import.meta.dirname, 'sidecut-scaffold.hashes.json'), 'utf8'),
  ) as Record<string, string>;
  const got = Object.fromEntries(
    files
      .filter((f) => f !== REPO_FILE)
      .map((f) => [
        f,
        createHash('sha256')
          .update(readFileSync(join(out, f)))
          .digest('hex'),
      ]),
  );
  expect(got).toEqual(want);
  expect(JSON.parse(readFileSync(join(out, REPO_FILE), 'utf8'))).toEqual({ profile: 'sidecut' });
});

test('arguments win over the repo file, which wins over the user file, which wins over the defaults', () => {
  const env = envWith({ org: 'user-org', authorName: 'User', prefix: 'user-', ci: 'sidecut' });
  const root = temp('repo');
  writeFileSync(join(root, REPO_FILE), JSON.stringify({ org: 'repo-org', prefix: 'repo-' }));
  const s = resolveSettings({ args: { org: 'arg-org' }, root, env });
  expect(s.org).toBe('arg-org');
  expect(s.prefix).toBe('repo-');
  expect(s.authorName).toBe('User');
  expect(s.ci).toBe('sidecut');
  expect(s.license).toBe(DEFAULTS.license);
  // A profile applies first within its layer, then that layer's own fields.
  expect(resolveSettings({ args: { profile: 'sidecut', ci: 'hosted' }, env }).ci).toBe('hosted');
  expect(resolveSettings({ args: { profile: 'sidecut', ci: 'hosted' }, env }).org).toBe(
    'SidecutStudio',
  );
});

test('with no settings anywhere, scaffolding writes nothing and returns the questions to ask', () => {
  const out = join(temp('none'), 'repo');
  const env = envWith();
  let caught: unknown;
  try {
    scaffoldPlugin(NOTES, out, env);
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(SettingsNeeded);
  const keys = (caught as SettingsNeeded).questions.map((q) => q.key);
  expect(keys).toEqual(
    expect.arrayContaining([
      'org',
      'authorName',
      'authorUrl',
      'prefix',
      'marketplace',
      'license',
      'ci',
      'houseStyle',
      'voice',
    ]),
  );
  // The Sidecut profile is a choice someone names, never an answer the questions suggest.
  expect(keys).not.toContain('profile');
  for (const q of (caught as SettingsNeeded).questions) expect(q.ask).not.toMatch(/sidecut/i);
  expect(existsSync(out)).toBe(false);

  // Answering with save: true keeps the answers, so the next scaffold doesn't ask.
  scaffoldPlugin({ ...NOTES, settings: ACME, save: true }, out, env);
  expect(readUserSettings(env)).toEqual(ACME);
  expect(userSettingsPath(env).startsWith(String(env.XDG_CONFIG_HOME))).toBe(true);
  const again = join(temp('again'), 'repo');
  expect(scaffoldPlugin(NOTES, again, env).length).toBeGreaterThan(0);
});

/** Builds a scaffolded repo's server and runs the repo checker over it. */
function checkScaffold(out: string): unknown[] {
  writeFileSync(join(out, 'package-lock.json'), '');
  symlinkSync(join(repoRoot, 'node_modules'), join(out, 'node_modules'));
  formatRepo(out);
  const built = spawnSync(process.execPath, ['scripts/build-server.ts'], {
    cwd: out,
    encoding: 'utf8',
  });
  expect(built.status, built.stderr).toBe(0);
  const report = new Report();
  checkRepo(out, report);
  return report.problems;
}

test('a plugin listed in another marketplace, on the default hosted CI, passes its own check', () => {
  const out = temp('listed');
  const files = scaffoldPlugin(
    { ...NOTES, settings: { ...ACME, marketplace: 'acme-tools/plugins' } },
    out,
    envWith(),
  );
  expect(files).not.toContain('.claude-plugin/marketplace.json');
  expect(readFileSync(join(out, 'README.md'), 'utf8')).toContain('notes-helper@plugins');
  expect(checkScaffold(out)).toEqual([]);
});

test('a scaffold that fails leaves the saved settings as they were', () => {
  const env = envWith({ ...ACME, prefix: 'acme-' });
  const before = readFileSync(userSettingsPath(env), 'utf8');
  const out = temp('taken');
  writeFileSync(join(out, 'already-here.txt'), 'x');
  expect(() =>
    scaffoldPlugin(
      { ...NOTES, id: 'acme-notes', settings: { org: 'other-org' }, save: true },
      out,
      env,
    ),
  ).toThrow(/isn't empty/);
  expect(readFileSync(userSettingsPath(env), 'utf8')).toBe(before);
});

test('saved settings resolve to the same values the scaffold just used', () => {
  const env = envWith(ACME);
  const first = join(temp('first'), 'repo');
  scaffoldPlugin(
    { ...NOTES, id: 'sidecut-notes', settings: { profile: 'sidecut' }, save: true },
    first,
    env,
  );
  expect(readUserSettings(env)).toEqual({ profile: 'sidecut' });
  expect(resolveSettings({ env })).toEqual(
    resolveSettings({ args: { profile: 'sidecut' }, env: envWith() }),
  );
});

test('values that would break a JSON or YAML file are refused before anything is written', () => {
  const out = join(temp('unsafe'), 'repo');
  const env = envWith();
  for (const settings of [
    { ...ACME, authorName: 'Acme "Tools"\nInc' },
    { ...ACME, org: 'acme tools' },
    { ...ACME, homepage: 'javascript:alert(1)' },
    { ...ACME, brandColor: 'orange' },
  ]) {
    expect(() => scaffoldPlugin({ ...NOTES, settings, save: true }, out, env)).toThrow();
  }
  expect(existsSync(out)).toBe(false);
  expect(readUserSettings(env)).toBeNull();
});

test('a repo with no answers file is checked with what its manifest says', () => {
  const sidecut = temp('no-file-sidecut');
  scaffoldPlugin(
    {
      ...NOTES,
      id: 'sidecut-notes',
      settings: { profile: 'sidecut' },
    },
    sidecut,
    envWith(),
  );
  rmSync(join(sidecut, REPO_FILE));
  expect(repoSettings(sidecut).org).toBe('SidecutStudio');
  expect(repoSettings(sidecut).ci).toBe('sidecut');
  expect(repoSettings(sidecut).prefix).toBe('sidecut-');

  const acme = temp('no-file-acme');
  scaffoldPlugin({ ...NOTES, settings: ACME }, acme, envWith());
  rmSync(join(acme, REPO_FILE));
  const s = repoSettings(acme);
  expect(s.org).toBe('acme-tools');
  expect(s.authorName).toBe('Acme Tools');
  expect(s.ci).toBe('hosted');
  expect(s.prefix).toBe('');
  expect(checkScaffold(acme)).toEqual([]);
});

test('a relative XDG_CONFIG_HOME is ignored', () => {
  expect(
    userSettingsPath({
      XDG_CONFIG_HOME: 'relative/dir',
      HOME: '/home/x',
      USERPROFILE: '/home/x',
    }),
  ).not.toContain('relative/dir');
});

test('a repo that kept the older sidecut markers and keys still reads, and sync moves its blocks over', () => {
  expect(packageConfig({ sidecut: { keep: { a: 'old' }, kind: 'app' } })).toEqual({
    keep: { a: 'old' },
    kind: 'app',
  });
  expect(
    packageConfig({ sidecut: { keep: { a: 'old' } }, agentskills: { keep: { b: 'new' } } }).keep,
  ).toEqual({ a: 'old', b: 'new' });
  const old =
    '# Notes\n\n<!-- sidecut:start house-style -->\n- old\n<!-- sidecut:end house-style -->\n';
  const template =
    '# T\n\n<!-- agentskills:start house-style -->\n- new\n<!-- agentskills:end house-style -->\n';
  expect(mergeBlocks(old, template, 'AGENTS.md')).toEqual({
    text: '# Notes\n\n<!-- agentskills:start house-style -->\n- new\n<!-- agentskills:end house-style -->\n',
  });
});

test('a repo made for someone else before the agentskills namespace keeps passing unchanged', () => {
  const out = temp('older');
  scaffoldPlugin({ ...NOTES, settings: { ...ACME, namespace: 'sidecut' } }, out, envWith());
  // A repo from 2.16 or earlier records no namespace; its files alone say which one it uses.
  writeFileSync(join(out, REPO_FILE), `${JSON.stringify(ACME, null, 2)}\n`);
  expect(readFileSync(join(out, 'AGENTS.md'), 'utf8')).toContain(
    '<!-- sidecut:start house-style -->',
  );
  expect(repoSettings(out).namespace).toBe('sidecut');
  expect(checkScaffold(out)).toEqual([]);
});

test("the user's own guides stay out of the repo's answers file", () => {
  const out = temp('guides');
  scaffoldPlugin(
    {
      ...NOTES,
      settings: { ...ACME, houseStyle: '/private/style.md', voice: 'https://x.example/v' },
    },
    out,
    envWith(),
  );
  expect(JSON.parse(readFileSync(join(out, REPO_FILE), 'utf8'))).toEqual(ACME);
  expect(repoSettings(out).namespace).toBe('agentskills');
});

test("new settings are the questions newer than the file's version that it doesn't answer", () => {
  const arrivals = {
    org: { version: 1, release: '2.0.0' },
    voice: { version: 2, release: '2.33.0' },
    houseStyle: { version: 2, release: '2.33.0' },
  };
  const file = '/home/jane/.config/agentskills/settings.json';
  const saved = { org: 'jane-doe', authorName: 'Jane Doe', houseStyle: 'docs/house.md' };
  // voice arrived after version 1 and isn't answered; houseStyle is answered, org predates the file.
  expect(newSettings(saved, 1, file, arrivals)).toEqual([
    {
      key: 'voice',
      file,
      since: '2.33.0',
      default: DEFAULTS.voice,
      ask: expect.stringMatching(/voice/),
    },
  ]);
  // Saved on version 2: asked once, never again.
  expect(newSettings(saved, 2, file, arrivals)).toEqual([]);
  // A profile answers every key.
  expect(newSettings({ profile: 'sidecut' }, 1, file, arrivals)).toEqual([]);
});

test('saving records the current settings version, and a file without one reads as version 1', () => {
  const env = envWith({ org: 'jane-doe', authorName: 'Jane Doe' });
  expect(userSettingsVersion(env)).toBe(1);
  writeUserSettings({ org: 'jane-doe', authorName: 'Jane Doe' }, env);
  expect(userSettingsVersion(env)).toBe(SETTINGS_VERSION);
  expect(readUserSettings(env)).toEqual({ org: 'jane-doe', authorName: 'Jane Doe' });
  expect(userSettingsVersion(envWith({ settingsVersion: 'two' }))).toBe(1);
  expect(userSettingsVersion(envWith())).toBe(1);
});

test('every setup question records when it arrived', () => {
  for (const q of QUESTIONS) expect(SETTING_ARRIVALS[q.key], q.key).toBeDefined();
});

test('a save raises the version only once it answers every new question', () => {
  // Every question is version 1 today, so an old file has none open and any save settles it.
  const saved = { org: 'jane-doe', authorName: 'Jane Doe' };
  expect(versionAfterSave(null, 1, {})).toBe(SETTINGS_VERSION);
  expect(versionAfterSave(saved, 1, { license: 'MIT' })).toBe(SETTINGS_VERSION);
  // With voice added in a later version, changing only the licence leaves it open; answering it,
  // even with the default, settles it.
  const arrivals = { ...SETTING_ARRIVALS, voice: { version: 2, release: '2.40.0' } };
  expect(versionAfterSave(saved, 1, { license: 'MIT' }, arrivals)).toBe(1);
  expect(versionAfterSave(saved, 1, { voice: '' }, arrivals)).toBe(2);
  // A profile answers every question.
  expect(versionAfterSave({ profile: 'sidecut' }, 1, {}, arrivals)).toBe(2);
  expect(versionAfterSave(saved, 1, { profile: 'sidecut' }, arrivals)).toBe(2);
});

test('a plugin whose only server is hosted carries its URL, no local server, and passes its own check', () => {
  const out = temp('hosted');
  const url = 'https://notes.example/mcp';
  const files = scaffoldPlugin({ ...NOTES, settings: ACME, hostedUrl: url }, out, envWith());
  expect(files).not.toContain('src/server/index.ts');
  for (const name of ['.mcp.json', 'mcp.json'])
    expect(JSON.parse(readFileSync(join(out, 'plugins/notes-helper', name), 'utf8'))).toEqual({
      mcpServers: { 'notes-helper': { type: 'http', url } },
    });
  expect(readFileSync(join(out, 'tests/plugin.test.ts'), 'utf8')).not.toContain('callServer');
  expect(readFileSync(join(out, 'SECURITY.md'), 'utf8')).toContain(url);
  expect(checkScaffold(out)).toEqual([]);
  expect(existsSync(join(out, 'plugins/notes-helper/scripts/server.mjs'))).toBe(false);
  const again = spawnSync(process.execPath, ['scripts/build-server.ts', '--check'], {
    cwd: out,
    encoding: 'utf8',
  });
  expect(again.status, again.stderr).toBe(0);
});

test('a hosted server URL must be https, or http on this machine', () => {
  for (const hostedUrl of ['http://notes.example/mcp', 'ftp://x', 'not a url'])
    expect(() =>
      scaffoldPlugin({ ...NOTES, settings: ACME, hostedUrl }, temp('bad-url'), envWith()),
    ).toThrow(/MCP_REMOTE/);
});
