import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'smol-toml';
import { templatesRoot } from '../../scaffold.ts';
import { current } from '../../settings.ts';
import {
  HOUSE_RULES,
  PUBLIC_SIDECUT_REPOS,
  SOLO_FILE,
  SOLO_LEGACY_FILE,
  SOLO_LEGACY_LOCAL_FILE,
  SOLO_LOCAL_FILE,
  soloSettings,
} from '../../sidecut-profile.ts';
import { repoName } from '../core/fleet.ts';
import type { Report } from '../core/report.ts';

type Pack = Record<string, unknown>;
type Layer = { file: string; team: boolean; packs: Pack[] };

const PACK_FIELDS = ['source', 'ref', 'path', 'pack'];
const FULL_SHA = /^[0-9a-f]{40}$/;
/** The first Agentskills release whose shared publish workflow reads `.solo/config.toml`. */
export const SOLO_RELEASE_TAG = 'v2.28.0';
const PUBLISH_PIN =
  /SidecutStudio\/sidecut-agentskills\/\.github\/workflows\/publish-plugin\.ya?ml@([\w.-]+)(?:\s+#\s*(v?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?))?/;

/** A git source as Solo reads one: a URL, an scp-style address, or a path ending in `.git`. */
export function isGitSource(source: string): boolean {
  return (
    /^(https?|ssh|git|file):\/\//.test(source) ||
    /^[\w.-]+@[\w.-]+:/.test(source) ||
    /\.git\/?$/.test(source)
  );
}

/** Whether Solo would load an entry: the same rules its settings reader drops entries by. */
function usable(e: Pack, team: boolean): boolean {
  if (Object.keys(e).some((k) => !PACK_FIELDS.includes(k))) return false;
  if (typeof e.source !== 'string' || !e.source.trim()) return false;
  for (const k of ['ref', 'path'])
    if (k in e && (typeof e[k] !== 'string' || !(e[k] as string).trim())) return false;
  if (
    'pack' in e &&
    !(
      typeof e.pack === 'string' ||
      (Array.isArray(e.pack) && e.pack.length > 0 && e.pack.every((p) => typeof p === 'string'))
    )
  )
    return false;
  const git = isGitSource(e.source);
  if (git && !e.ref) return false;
  if (!git && ('ref' in e || 'path' in e)) return false;
  if (!git && (e.source.startsWith('/') || e.source.split('/').includes('..'))) return false;
  // Solo reads a `~/` folder from the local and personal files only.
  if (!git && team && e.source.startsWith('~/')) return false;
  if (
    'path' in e &&
    ((e.path as string).startsWith('/') || (e.path as string).split('/').includes('..'))
  )
    return false;
  return true;
}

const trim = (s: string) => s.replace(/\/+$/, '');
const HOME_REPO = new RegExp(`(^|[/:])SidecutStudio/${HOUSE_RULES.repo}(\\.git)?/?$`);

/** Whether a folder (a git `path` or a folder `source`) with its `pack` field picks house-rules. */
function picksHouseRules(folder: string, pack: unknown): boolean {
  const f = trim(folder);
  const names = pack === undefined ? null : [pack].flat().map(String);
  if (f === HOUSE_RULES.path || f.endsWith(`/${HOUSE_RULES.path}`))
    return names === null || names.includes(HOUSE_RULES.pack);
  if (
    f === `${HOUSE_RULES.path}/${HOUSE_RULES.pack}` ||
    f.endsWith(`/${HOUSE_RULES.path}/${HOUSE_RULES.pack}`)
  )
    return names === null || names.includes(HOUSE_RULES.pack);
  return false;
}

/**
 * How an entry pins Home's house-rules pack: `{ ref }` for Home's git repo at a ref, `{ ref: null }`
 * for a folder read as it is (a Home checkout, or Home's own repo), or null when it doesn't. An
 * entry Solo would drop is no pin.
 */
export function houseRulesPin(p: Pack, team = true): { ref: string | null } | null {
  if (!usable(p, team)) return null;
  const source = p.source as string;
  if (isGitSource(source)) {
    if (!HOME_REPO.test(trim(source))) return null;
    if (typeof p.path !== 'string' || !picksHouseRules(p.path, p.pack)) return null;
    return { ref: p.ref as string };
  }
  return picksHouseRules(source, p.pack) ? { ref: null } : null;
}

/** Whether an entry pins Home's house-rules pack, by Solo's rules for the team file. */
export function pinsHouseRules(p: Pack): boolean {
  return houseRulesPin(p) !== null;
}

const VERSION = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;

/** Whether `ref` is a release or prerelease tag. */
export const isVersionTag = (ref: string) => VERSION.test(ref);

/** Whether tag `a` is older than tag `b`; a prerelease is older than its release. */
export function olderTag(a: string, b: string): boolean {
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
  // Prerelease identifiers compare one by one: numbers as numbers, below any word.
  const ia = pa.split('.');
  const ib = pb.split('.');
  for (let i = 0; i < Math.max(ia.length, ib.length); i++) {
    const [u, v] = [ia[i], ib[i]];
    if (u === undefined) return true;
    if (v === undefined) return false;
    if (u === v) continue;
    const [nu, nv] = [/^\d+$/.test(u), /^\d+$/.test(v)];
    if (nu && nv) return Number(u) < Number(v);
    if (nu !== nv) return nu;
    return u < v;
  }
  return false;
}

const VERSION_LINE = /^#\s*solo-template-version:\s*(\d+)\s*$/m;

/** The Solo template version a settings file names in its first comment lines, or undefined. */
export function soloTemplateVersion(text: string): number | undefined {
  // Only the comment block that opens the file, where Solo writes it.
  const head = text.split('\n');
  const end = head.findIndex((line) => line.trim() !== '' && !line.trimStart().startsWith('#'));
  const match = VERSION_LINE.exec(head.slice(0, end === -1 ? head.length : end).join('\n'));
  return match ? Number(match[1]) : undefined;
}

/** The Solo template version this release's `.solo/config.toml` template is written on. */
export const SOLO_TEMPLATE_VERSION =
  soloTemplateVersion(readFileSync(join(templatesRoot, 'solo', SOLO_FILE + '.tmpl'), 'utf8')) ?? 1;

/**
 * A `.solo/config.toml` written on an older Solo template than this release's (`SOLO_TEMPLATE`),
 * whose newer keys nobody has answered; and a repo with no context pack folder for `solo packs` to
 * read (`STARTER_DOCS`). Both advisories: Solo asks the new keys itself, and Home's sync bot brings
 * the baseline keys.
 */
function checkSoloStart(root: string, report: Report): void {
  let text: string;
  try {
    text = readFileSync(join(root, SOLO_FILE), 'utf8');
  } catch {
    return;
  }
  const found = soloTemplateVersion(text);
  const version = found ?? 1;
  const on =
    found === undefined
      ? 'has no `# solo-template-version` line, which Solo reads as template version 1'
      : `is on Solo settings template version ${version}`;
  if (version < SOLO_TEMPLATE_VERSION)
    report.add(
      'SOLO_TEMPLATE',
      SOLO_FILE,
      1,
      `${SOLO_FILE} ${on}; this release writes version ${SOLO_TEMPLATE_VERSION}, whose newer keys (such as the reviewer model tiers) Solo still asks about.`,
      "`solo config` lists them as new_settings; answer them with `solo config --answer key=value --write`, which raises the version line, and match the keys Home's Solo baseline sets.",
    );
  if (!existsSync(join(root, 'docs', 'context-packs')))
    report.add(
      'STARTER_DOCS',
      'docs/context-packs/',
      undefined,
      "There is no docs/context-packs/ folder, so `solo packs` has none of this repo's own rules to match a change against.",
      'Start it with a README.md that lists the packs and one pack folder holding a rule this repo already follows; a new repo from the template shows the shape.',
    );
}

/** Each settings layer's `[[packs]]`, or a note naming a file that isn't TOML. */
function layers(root: string, file: string): { layers: Layer[]; unreadable: string[] } {
  const local =
    file === SOLO_LEGACY_FILE ? [SOLO_LEGACY_LOCAL_FILE, SOLO_LOCAL_FILE] : [SOLO_LOCAL_FILE];
  // Solo's personal settings; XDG_CONFIG_HOME stands in for ~/.config where it's set (tests).
  const config = process.env.XDG_CONFIG_HOME || join(homedir(), '.config');
  const files = [
    { path: join(root, file), file, team: true },
    ...local.map((f) => ({ path: join(root, f), file: f, team: false })),
    {
      path: join(config, 'solo', 'preferences.toml'),
      file: '~/.config/solo/preferences.toml',
      team: false,
    },
  ];
  const out: Layer[] = [];
  const unreadable: string[] = [];
  for (const f of files) {
    if (!existsSync(f.path)) continue;
    try {
      const packs = (parse(readFileSync(f.path, 'utf8')) as { packs?: unknown }).packs;
      const list = Array.isArray(packs)
        ? (packs.filter((p) => p && typeof p === 'object' && !Array.isArray(p)) as Pack[])
        : [];
      out.push({ file: f.file, team: f.team, packs: list });
    } catch {
      unreadable.push(f.file);
    }
  }
  return { layers: out, unreadable };
}

type PublishPin = { file: string; ref: string; version?: string };

/**
 * Each `publish-plugin.yml@<ref>` pin in the repo's workflows, with its file and the `# vX.Y.Z`
 * comment a sha pin carries; commented-out lines don't count.
 */
function publishPins(root: string): PublishPin[] {
  const dir = join(root, '.github', 'workflows');
  if (!existsSync(dir)) return [];
  const pins: PublishPin[] = [];
  for (const name of readdirSync(dir)
    .filter((n) => /\.ya?ml$/.test(n))
    .sort()) {
    for (const line of readFileSync(join(dir, name), 'utf8').split('\n')) {
      if (line.trimStart().startsWith('#')) continue;
      const m = PUBLISH_PIN.exec(line);
      if (m) pins.push({ file: `.github/workflows/${name}`, ref: m[1] ?? '', version: m[2] });
    }
  }
  return pins;
}

/**
 * How a publish pin compares with the release whose workflow reads `.solo/`: `old` or `ok` for a
 * tag, or a sha with its `# vX.Y.Z` comment; `sha` for a sha with no comment, which can't be
 * compared; `ok` for a branch such as `main` or `v2`, which reads the newest script.
 */
export function releasePin(pin: { ref: string; version?: string }): 'old' | 'ok' | 'sha' {
  const tag = FULL_SHA.test(pin.ref) || /^[0-9a-f]{7,39}$/.test(pin.ref) ? pin.version : pin.ref;
  if (tag === undefined) return 'sha';
  if (!isVersionTag(tag)) return 'ok';
  return olderTag(tag, SOLO_RELEASE_TAG) ? 'old' : 'ok';
}

const pinName = (p: PublishPin) =>
  /^[0-9a-f]{7,40}$/.test(p.ref)
    ? `${p.ref.slice(0, 7)}${p.version ? ` (${p.version})` : ''}`
    : p.ref;

const shaNote = (p: PublishPin) =>
  `${p.file} pins publish-plugin.yml at commit ${p.ref.slice(0, 7)} with no \`# vX.Y.Z\` comment, so it can't be compared with ${SOLO_RELEASE_TAG}; add the version comment, and make sure its release script reads ${SOLO_FILE} before the settings move.`;

/**
 * The sidecut profile's settings checks: settings still in the legacy settings file, or one left
 * behind beside `.solo/config.toml` (`SOLO_LEGACY`); settings in `.solo/` while the shared
 * publish workflow is pinned before it reads them (`SOLO_RELEASE_PIN`, blocking); settings that
 * don't pin Home's house-rules pack at the profile's tag or newer (`SOLO_PACKS`); and a public
 * repo whose committed settings pin it (`SOLO_PACKS_PUBLIC`). A public repo pins the pack in its
 * gitignored local file or personal settings, so those count when they're present.
 */
export function checkSoloSettings(root: string, report: Report): void {
  if (current().workflow !== 'solo') return;
  const file = soloSettings(root);
  if (!file) return;
  const pins = publishPins(root);
  if (file === SOLO_LEGACY_FILE) {
    const old = pins.filter((p) => releasePin(p) === 'old');
    for (const p of pins) if (releasePin(p) === 'sha') report.notes.push(shaNote(p));
    const first = old.length
      ? `First move ${old.map((p) => `${p.file}'s publish-plugin.yml pin (${pinName(p)})`).join(' and ')} to ${SOLO_RELEASE_TAG} or later, since an older release script reads only ${SOLO_LEGACY_FILE}. Then run`
      : 'Run';
    report.add(
      'SOLO_LEGACY',
      SOLO_LEGACY_FILE,
      undefined,
      `Solo's settings are still in ${SOLO_LEGACY_FILE}, which Solo reads for one more release.`,
      `${first} \`solo config --migrate\`, then \`--write\` once the diff looks right; it moves them to ${SOLO_FILE}.`,
    );
  } else {
    checkSoloStart(root, report);
    if (existsSync(join(root, SOLO_LEGACY_FILE)))
      report.add(
        'SOLO_LEGACY',
        SOLO_LEGACY_FILE,
        undefined,
        `${SOLO_LEGACY_FILE} sits beside ${SOLO_FILE}; Solo reads only ${SOLO_FILE} and lists the old file as stale.`,
        `Delete ${SOLO_LEGACY_FILE} once its settings are in ${SOLO_FILE}.`,
      );
    for (const p of pins) {
      const kind = releasePin(p);
      if (kind === 'old')
        report.add(
          'SOLO_RELEASE_PIN',
          p.file,
          undefined,
          `The shared publish workflow is pinned at ${pinName(p)}, whose release script reads only ${SOLO_LEGACY_FILE}, but this repo's settings are in ${SOLO_FILE}, so the release fails.`,
          `Pin SidecutStudio/sidecut-agentskills/.github/workflows/publish-plugin.yml at ${SOLO_RELEASE_TAG} or later.`,
        );
      else if (kind === 'sha') report.notes.push(shaNote(p));
    }
  }

  const { layers: found, unreadable } = layers(root, file);
  for (const f of unreadable)
    report.add(
      'SOLO_PACKS',
      f,
      undefined,
      `${f} isn't TOML, so its [[packs]] can't be read.`,
      'Fix the file so Solo can read it.',
    );
  const where = `${HOUSE_RULES.repo}'s ${HOUSE_RULES.path}/${HOUSE_RULES.pack}`;
  const pinned = found.flatMap((l) =>
    l.packs.flatMap((p) => {
      const pin = houseRulesPin(p, l.team);
      return pin ? [{ ...pin, layer: l }] : [];
    }),
  );
  const isPublic = PUBLIC_SIDECUT_REPOS.has(repoName(root).toLowerCase());
  const committed = pinned.filter((p) => p.layer.team);
  if (isPublic && committed.length)
    report.add(
      'SOLO_PACKS_PUBLIC',
      file,
      undefined,
      `This public repo pins ${where} in its committed ${file}, which publishes the private source.`,
      `Move the [[packs]] entry to ${SOLO_LOCAL_FILE} (gitignored) or ~/.config/solo/preferences.toml.`,
    );
  const how = `A private repo pins it under [[packs]] in ${file}; a public one in ${SOLO_LOCAL_FILE} or ~/.config/solo/preferences.toml only, so the private source isn't published, and its CI, which has neither, is expected to show this advisory. Use source = Home's repo, ref = "${HOUSE_RULES.tag}", path = "${HOUSE_RULES.path}", pack = "${HOUSE_RULES.pack}".`;
  if (pinned.length === 0) {
    if (unreadable.length === 0 || found.length > 0)
      report.add(
        'SOLO_PACKS',
        file,
        undefined,
        `The Solo settings don't pin the house-rules pack (${where}).`,
        how,
      );
    return;
  }
  // A folder read as it is, or a tag at the profile's or newer, is current.
  const refs = pinned.map((p) => p.ref);
  if (refs.some((ref) => ref === null || (isVersionTag(ref) && !olderTag(ref, HOUSE_RULES.tag))))
    return;
  const tags = refs.filter((r): r is string => r !== null && isVersionTag(r));
  if (tags.length === refs.length)
    report.add(
      'SOLO_PACKS',
      file,
      undefined,
      `The house-rules pack is pinned at ${tags.join(', ')}, older than ${HOUSE_RULES.tag}.`,
      how,
    );
  else
    report.add(
      'SOLO_PACKS',
      file,
      undefined,
      `The house-rules pack is pinned at ${refs.join(', ')}, which can't be compared with ${HOUSE_RULES.tag}${refs.some((r) => r && FULL_SHA.test(r)) ? ' (a commit)' : ''}.`,
      `Pin a release tag, ${HOUSE_RULES.tag} or newer. ${how}`,
    );
}
