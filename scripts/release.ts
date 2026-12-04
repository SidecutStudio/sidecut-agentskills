import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { parse } from 'smol-toml';

const root = process.cwd();
const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

/**
 * Which plugin a release describes, and its version. By default the package is the plugin. An app
 * repo whose package names the app sets `plugin`, and the plugin's manifests carry the version.
 */
export function releaseSource(
  pkg: { name: string; version?: string },
  codex: { name: string; version: string },
  claude: { name: string; version: string },
  plugin = '',
) {
  const id = plugin || pkg.name;
  if (codex.name !== id || claude.name !== id || (!plugin && pkg.name !== id))
    throw new Error('The package and both manifests must describe the same plugin.');
  return { id, version: plugin ? codex.version : (pkg.version ?? '') };
}

export function releasePlan(
  version: string,
  codex: { version: string },
  claude: { version: string },
  changelog: string,
  id: string,
) {
  if (!semver.test(version)) throw new Error('Use a stable version such as 0.7.0, without v.');
  if (codex.version !== version || claude.version !== version)
    throw new Error('The requested version must match both plugin manifests.');
  const sections = [
    ...changelog.matchAll(
      /^## \[?([0-9]+\.[0-9]+\.[0-9]+)\]?(?: - \d{4}-\d{2}-\d{2})?\s*\n([\s\S]*?)(?=^## |$(?![\s\S]))/gm,
    ),
  ];
  if (sections[0]?.[1] !== version || !sections[0][2]?.trim())
    throw new Error('The first changelog entry must describe the requested version.');
  return {
    version,
    tag: `v${version}`,
    archive: `${id}-${version}.zip`,
    notes: sections[0][2].trim(),
  };
}

export function newerVersion(left: string, right: string) {
  const a = left.split('.').map(BigInt);
  const b = right.split('.').map(BigInt);
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return (a[i] ?? 0n) > (b[i] ?? 0n);
  }
  return false;
}

// Checks that read only the pull request, such as its title, never run on the commit main gets.
const PULL_REQUEST_ONLY = new Set(['pr-title']);

export function requiredChecksPass(
  required: string[],
  checks: { id: number; name: string; status: string; conclusion: string | null }[],
) {
  if (!required.length) throw new Error('No required checks are configured.');
  const onCommit = required.filter((check) => !PULL_REQUEST_ONLY.has(check));
  if (!onCommit.length)
    throw new Error('Every required check runs only on pull requests, so none can gate a release.');
  for (const name of onCommit) {
    const latest = checks.filter((check) => check.name === name).sort((a, b) => b.id - a.id)[0];
    if (latest?.status !== 'completed' || latest.conclusion !== 'success')
      throw new Error(`Required check ${name} has not passed on the release commit.`);
  }
}

const run = (command: string, args: string[]) => {
  const result = spawnSync(command, args, {
    cwd: root,
    env: { ...process.env, TZ: 'UTC' },
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} ${args[0]}: ${result.stderr.trim()}`);
  return result.stdout.trim();
};
const git = (...args: string[]) => run('git', args);
const gh = (...args: string[]) => run('gh', args);

type Asset = { name: string; digest: string | null; id?: number; state?: string };
type Release = {
  tag_name: string;
  draft: boolean;
  prerelease: boolean;
  assets: Asset[];
  html_url: string;
};
type Ref = { ref: string; object: { type: string; sha: string } };

export function findRelease(repo: string, tag: string, provider = gh): Release | undefined {
  // The direct endpoint may omit a draft. A failed request only means absence on an explicit 404.
  try {
    return JSON.parse(provider('api', `repos/${repo}/releases/tags/${tag}`));
  } catch (error) {
    if (!/\(HTTP 404\)$/.test(String(error))) throw error;
  }
  const pages: Release[][] = JSON.parse(
    provider('api', '--paginate', '--slurp', `repos/${repo}/releases?per_page=100`),
  );
  const matches = pages.flat().filter((item) => item.tag_name === tag);
  if (matches.length > 1) throw new Error(`${tag}: more than one matching release.`);
  return matches[0];
}

/**
 * How long a read waits for GitHub to show a write: about three minutes in all. On 2 Dec 2026 a
 * just-created draft took minutes to show, and the 15 seconds this used to wait failed two releases.
 */
export const RELEASE_READ_DELAYS = [1_000, 2_000, 4_000, 8_000, 15_000, 30_000, 60_000, 60_000];

export async function waitForRelease(
  lookup: () => Release | undefined,
  ready: (release: Release) => boolean,
  delays = RELEASE_READ_DELAYS,
) {
  let current = lookup();
  for (const delay of delays) {
    if (current && ready(current)) return current;
    await setTimeout(delay);
    current = lookup();
  }
  return current && ready(current) ? current : undefined;
}

export function missingAssets(release: Release, expected: Map<string, string>) {
  return [...expected]
    .filter(([name, digest]) => {
      const asset = release.assets.find((item) => item.name === name);
      if (release.draft && asset?.state === 'starter' && asset.digest === null) return true;
      if (asset && asset.digest !== digest)
        throw new Error(`Existing release asset differs: ${name}.`);
      return !asset;
    })
    .map(([name]) => name);
}

/** Whether a commit is on main, from GitHub's compare status of commit...main. */
export function onMain(status: string) {
  return status === 'identical' || status === 'ahead';
}

export function releaseCommit(
  head: string,
  tagged: string | undefined,
  ancestor: (sha: string) => boolean,
) {
  if (tagged === undefined) return head;
  if (!ancestor(tagged)) throw new Error('The existing version tag is outside main history.');
  return tagged;
}

const plugin = process.env.RELEASE_PLUGIN ?? '';
if (plugin && !/^[a-z][a-z0-9-]*$/.test(plugin)) throw new Error('Invalid plugin name.');
const id = plugin || (JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).name as string);

function planAt(commit: string) {
  const file = (path: string) => git('show', `${commit}:${path}`);
  const pkg = JSON.parse(file('package.json'));
  const codex = JSON.parse(file(`plugins/${id}/.codex-plugin/plugin.json`));
  const claude = JSON.parse(file(`plugins/${id}/.claude-plugin/plugin.json`));
  const { version } = releaseSource(pkg, codex, claude, plugin);
  const plan = releasePlan(version, codex, claude, file(`plugins/${id}/CHANGELOG.md`), id);
  return { ...plan, title: `${codex.interface?.displayName ?? id} ${plan.version}` };
}

async function main() {
  const [mode, ...extra] = process.argv.slice(2);
  const head = git('rev-parse', 'HEAD');
  const plan = planAt(head);
  if (extra.length || (mode !== plan.version && mode !== '--publish-current'))
    throw new Error('Usage: node scripts/release.ts <package-version> | --publish-current (CI)');
  if (mode !== '--publish-current') {
    console.log(JSON.stringify(plan, null, 2));
    return;
  }

  const repo = process.env.GITHUB_REPOSITORY;
  if (
    process.env.GITHUB_ACTIONS !== 'true' ||
    process.env.RELEASE_SHA !== head ||
    !repo ||
    !/^[\w.-]+\/[\w.-]+$/.test(repo)
  )
    throw new Error('Publish through the Release workflow at its checked commit.');
  // A commit that merged just before another still gets its own version: it only has to be on main.
  const isOnMain = () =>
    onMain(JSON.parse(gh('api', `repos/${repo}/compare/${head}...main`)).status);
  if (!isOnMain()) throw new Error('This commit is no longer on main; refusing to release it.');

  const refs: Ref[] = JSON.parse(gh('api', `repos/${repo}/git/matching-refs/tags/v`));
  const tag = refs.find((entry) => entry.ref === `refs/tags/${plan.tag}`);
  const ancestor = (sha: string) =>
    spawnSync('git', ['merge-base', '--is-ancestor', sha, head], { cwd: root }).status === 0;
  const tagged = tag ? git('rev-parse', `refs/tags/${plan.tag}^{commit}`) : undefined;
  if (tag && tag.object.sha !== git('rev-parse', `refs/tags/${plan.tag}`))
    throw new Error('The remote tag changed since checkout. Rerun Release.');
  // A later commit at the same version may have been released first; then this one has nothing to do.
  const laterTag =
    tagged !== undefined &&
    !ancestor(tagged) &&
    spawnSync('git', ['merge-base', '--is-ancestor', head, tagged], { cwd: root }).status === 0;
  if (laterTag) {
    const published = findRelease(repo, plan.tag);
    if (published && !published.draft) {
      console.log(
        `Already published ${plan.tag} at a later commit ${tagged}: ${published.html_url}`,
      );
      return;
    }
  }
  const commit = releaseCommit(head, tagged, ancestor);
  const plugin = `plugins/${id}`;
  if (tagged && git('rev-parse', `${head}:${plugin}`) !== git('rev-parse', `${commit}:${plugin}`))
    throw new Error(
      `${plan.tag}: main contains different plugin content. Bump the package version.`,
    );
  const taggedPlan = planAt(commit);
  if (taggedPlan.tag !== plan.tag) throw new Error('The existing tag describes another version.');
  const existing = findRelease(repo, plan.tag);
  const assetNames = [plan.archive, `${plan.archive}.sha256`];
  if (existing && !existing.draft) {
    if (
      !tag ||
      existing.prerelease ||
      assetNames.some((name) => !existing.assets.some((asset) => asset.name === name))
    )
      throw new Error(`${plan.tag}: published release is incomplete. Fix it in a new version.`);
    console.log(`Already published ${plan.tag} at ${commit}: ${existing.html_url}`);
    return;
  }
  // Publish an older version that a quicker run overtook, but never move Latest backwards.
  const latest = !refs.some((ref) => {
    const version = ref.ref.slice('refs/tags/v'.length);
    return semver.test(version) && newerVersion(version, plan.version);
  });
  if (existing?.prerelease) throw new Error('A prerelease already uses this stable tag.');
  for (const sha of new Set([head, commit])) {
    // Solo's settings: .solo/config.toml since Solo 0.49.0, solo-workflow.toml before it.
    const settings = ['.solo/config.toml', 'solo-workflow.toml'].find(
      (file) => spawnSync('git', ['cat-file', '-e', `${sha}:${file}`], { cwd: root }).status === 0,
    );
    if (!settings)
      throw new Error(`No Solo settings at ${sha}; the release reads its merge gate there.`);
    const policy = parse(git('show', `${sha}:${settings}`)) as { required_checks: string[] };
    const pages = JSON.parse(
      gh(
        'api',
        '--paginate',
        '--slurp',
        `repos/${repo}/commits/${sha}/check-runs?per_page=100&filter=all`,
      ),
    );
    requiredChecksPass(
      policy.required_checks,
      pages.flatMap((page: { check_runs: [] }) => page.check_runs),
    );
  }

  const assertMain = () => {
    if (!isOnMain()) throw new Error('This commit is no longer on main; refusing to release it.');
  };
  const stage = mkdtempSync(join(tmpdir(), 'sidecut-release-'));
  try {
    const archive = join(stage, plan.archive);
    git(
      'archive',
      '--format=zip',
      '-0',
      `--mtime=${git('show', '-s', '--format=%cI', commit)}`,
      `--prefix=${id}/`,
      '-o',
      archive,
      `${commit}:plugins/${id}`,
    );
    const digest = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');
    const checksum = `${archive}.sha256`;
    writeFileSync(checksum, `${digest(archive)}  ${plan.archive}\n`);
    const expected = new Map(
      assetNames.map((name) => [name, `sha256:${digest(join(stage, name))}`]),
    );
    const notes = join(stage, 'notes.md');
    writeFileSync(notes, taggedPlan.notes);

    assertMain();
    if (!tag)
      gh(
        'api',
        '--method',
        'POST',
        `repos/${repo}/git/refs`,
        '-f',
        `ref=refs/tags/${plan.tag}`,
        '-f',
        `sha=${commit}`,
      );
    if (!existing)
      gh(
        'release',
        'create',
        plan.tag,
        '--repo',
        repo,
        '--verify-tag',
        '--draft',
        '--title',
        taggedPlan.title,
        '--notes-file',
        notes,
      );
    const lookup = () => findRelease(repo, plan.tag);
    const draft = await waitForRelease(lookup, (release) => release.draft);
    if (!draft) throw new Error('The draft is unavailable. Rerun Release to reconcile it.');
    for (const name of missingAssets(draft, expected)) {
      const starter = draft.assets.find(
        (asset) => asset.name === name && asset.state === 'starter',
      );
      if (starter) {
        if (!Number.isSafeInteger(starter.id))
          throw new Error(`Invalid draft asset ID for ${name}.`);
        gh('api', '--method', 'DELETE', `repos/${repo}/releases/assets/${starter.id}`);
      }
      gh('release', 'upload', plan.tag, join(stage, name), '--repo', repo);
    }
    const uploaded = await waitForRelease(
      lookup,
      (release) => release.draft && missingAssets(release, expected).length === 0,
    );
    if (!uploaded)
      throw new Error('Release assets are not ready. Rerun Release to reconcile them.');
    assertMain();
    gh('release', 'edit', plan.tag, '--repo', repo, '--draft=false', `--latest=${latest}`);
    const published = await waitForRelease(
      lookup,
      (release) => !release.draft && missingAssets(release, expected).length === 0,
    );
    if (!published) throw new Error('Could not verify publication. Rerun Release to confirm.');
    console.log(`Published ${plan.tag} at ${commit}: ${published.html_url}`);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

if (import.meta.main) await main();
