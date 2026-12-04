import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, test } from 'vitest';
import {
  findRelease,
  missingAssets,
  newerVersion,
  onMain,
  RELEASE_READ_DELAYS,
  releaseCommit,
  releasePlan,
  releaseSource,
  requiredChecksPass,
  waitForRelease,
} from '../scripts/release.ts';
import { renderFile, settingsVars } from '../src/server/scaffold.ts';

const changelog =
  '# Changelog\n\n## [1.2.0] - 2026-11-13\n\n### Added\n\n- A thing.\n\n## [1.1.0]\n';

describe('release script', () => {
  const manifest = (name: string, version: string) => ({ name, version });

  test('by default the package is the plugin and carries the version', () => {
    const pkg = { name: 'sidecut-solo', version: '0.43.0' };
    const both = manifest('sidecut-solo', '0.43.0');
    expect(releaseSource(pkg, both, both)).toEqual({ id: 'sidecut-solo', version: '0.43.0' });
    expect(() => releaseSource({ name: 'app', version: '0.1.0' }, both, both)).toThrow(
      'same plugin',
    );
  });

  test('an app repo names its plugin, whose manifests carry the version', () => {
    const pkg = { name: 'pair-board', version: '0.1.0' };
    const both = manifest('sidecut-pair-board', '0.9.0');
    expect(releaseSource(pkg, both, both, 'sidecut-pair-board')).toEqual({
      id: 'sidecut-pair-board',
      version: '0.9.0',
    });
    expect(() =>
      releaseSource(pkg, manifest('other', '0.9.0'), both, 'sidecut-pair-board'),
    ).toThrow('same plugin');
  });

  test('plans the tag, archive and notes from matching manifests and CHANGELOG', () => {
    expect(
      releasePlan(
        '1.2.0',
        { version: '1.2.0' },
        { version: '1.2.0' },
        changelog,
        'sidecut-agentskills',
      ),
    ).toEqual({
      version: '1.2.0',
      tag: 'v1.2.0',
      archive: 'sidecut-agentskills-1.2.0.zip',
      notes: '### Added\n\n- A thing.',
    });
  });

  test('refuses a version the manifests or CHANGELOG do not describe', () => {
    expect(() =>
      releasePlan(
        '1.2.0',
        { version: '1.1.0' },
        { version: '1.2.0' },
        changelog,
        'sidecut-agentskills',
      ),
    ).toThrow('both plugin manifests');
    expect(() =>
      releasePlan(
        '1.3.0',
        { version: '1.3.0' },
        { version: '1.3.0' },
        changelog,
        'sidecut-agentskills',
      ),
    ).toThrow('first changelog entry');
    expect(() =>
      releasePlan(
        'v1.2.0',
        { version: 'v1.2.0' },
        { version: 'v1.2.0' },
        changelog,
        'sidecut-agentskills',
      ),
    ).toThrow('stable version');
  });

  test('recovers a tag on an earlier checked main commit', () => {
    expect(releaseCommit('new', undefined, () => false)).toBe('new');
    expect(releaseCommit('new', 'old', (sha) => sha === 'old')).toBe('old');
    expect(() => releaseCommit('new', 'off-main', () => false)).toThrow('outside main');
  });

  test('resumes a partial draft without replacing assets', () => {
    const release = {
      tag_name: 'v1.2.0',
      draft: true,
      prerelease: false,
      html_url: '',
      assets: [{ name: 'plugin.zip', digest: 'sha256:zip' }],
    };
    const expected = new Map([
      ['plugin.zip', 'sha256:zip'],
      ['plugin.zip.sha256', 'sha256:sum'],
    ]);
    expect(missingAssets(release, expected)).toEqual(['plugin.zip.sha256']);
    release.assets.push({ name: 'plugin.zip.sha256', digest: 'sha256:sum' });
    expect(missingAssets(release, expected)).toEqual([]);
    expect(() => missingAssets(release, new Map([['plugin.zip', 'sha256:other']]))).toThrow(
      'differs',
    );
  });

  test('recovers a draft after a tag lookup 404 but fails closed on other errors', () => {
    const draft = { tag_name: 'v1.2.0', draft: true };
    expect(
      findRelease('Studio/plugin', 'v1.2.0', (...args) => {
        if (args.includes('--paginate')) return JSON.stringify([[draft]]);
        throw new Error('gh: HTTP error (HTTP 404)');
      }),
    ).toEqual(draft);
    expect(() =>
      findRelease('Studio/plugin', 'v1.2.0', () => {
        throw new Error('network unavailable');
      }),
    ).toThrow('network unavailable');
  });

  test('waits for GitHub reads to catch up without retrying writes', async () => {
    const draft = { tag_name: 'v1.2.0', draft: true, prerelease: false, html_url: '', assets: [] };
    const states = [undefined, undefined, draft];
    expect(
      await waitForRelease(
        () => states.shift(),
        (release) => release.draft,
        [1, 1],
      ),
    ).toEqual(draft);
    expect(
      await waitForRelease(
        () => undefined,
        () => true,
        [1],
      ),
    ).toBeUndefined();
  });

  test('a read waits minutes, not seconds, for GitHub to show a write', () => {
    const total = RELEASE_READ_DELAYS.reduce((a, b) => a + b, 0);
    expect(total).toBeGreaterThanOrEqual(120_000);
    expect(total).toBeLessThanOrEqual(300_000);
  });

  test('a commit main has moved past is still on main', () => {
    expect(onMain('identical')).toBe(true);
    expect(onMain('ahead')).toBe(true);
    expect(onMain('behind')).toBe(false);
    expect(onMain('diverged')).toBe(false);
  });

  test('compares versions numerically', () => {
    expect(newerVersion('0.10.0', '0.9.0')).toBe(true);
    expect(newerVersion('0.9.0', '0.10.0')).toBe(false);
    expect(newerVersion('1.0.0', '1.0.0')).toBe(false);
  });

  test('every required check must have passed on its latest run', () => {
    const run = (id: number, name: string, conclusion: string | null, status = 'completed') => ({
      id,
      name,
      status,
      conclusion,
    });
    expect(() =>
      requiredChecksPass(['check'], [run(1, 'check', 'success'), run(2, 'check', 'failure')]),
    ).toThrow('check');
    expect(() => requiredChecksPass(['check', 'secrets'], [run(1, 'check', 'success')])).toThrow(
      'secrets',
    );
    expect(() => requiredChecksPass(['check'], [run(1, 'check', null, 'in_progress')])).toThrow();
    expect(() => requiredChecksPass([], [])).toThrow('No required checks');
    requiredChecksPass(['check'], [run(1, 'check', 'failure'), run(2, 'check', 'success')]);
  });
});

type Gate = typeof requiredChecksPass;
const ran = (name: string, conclusion: string | null = 'success') => ({
  id: 1,
  name,
  status: 'completed',
  conclusion,
});

// pr-title reads only the pull request, so it never runs on the commit main gets. The publisher here
// and the one every plugin repo gets from the template both leave it out of the release gate.
async function templateGate(): Promise<Gate> {
  const root = mkdtempSync(join(tmpdir(), 'release-template-'));
  mkdirSync(join(root, 'scripts'));
  writeFileSync(join(root, 'package.json'), '{ "name": "sidecut-example" }\n');
  symlinkSync(join(import.meta.dirname, '..', 'node_modules'), join(root, 'node_modules'));
  const file = join(root, 'scripts', 'release.ts');
  writeFileSync(file, renderFile('repo/scripts/release.ts.tmpl', settingsVars('sidecut-example')));
  try {
    return (await import(pathToFileURL(file).href)).requiredChecksPass;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

describe.each([
  ['publisher', async () => requiredChecksPass],
  ['template', templateGate],
])('the %s release gate', (_, load: () => Promise<Gate>) => {
  test("doesn't wait for pr-title, which never runs on a main commit", async () => {
    const gate = await load();
    expect(() => gate(['gate', 'pr-title'], [ran('gate')])).not.toThrow();
    expect(() => gate(['gate', 'pr-title'], [ran('gate', 'failure')])).toThrow(/gate/);
    expect(() => gate(['gate', 'pr-title'], [])).toThrow(/gate/);
  });

  test('refuses a gate that only pull-request checks make up', async () => {
    const gate = await load();
    expect(() => gate(['pr-title'], [ran('pr-title')])).toThrow(/only on pull requests/);
  });
});
