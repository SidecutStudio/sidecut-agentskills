import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'smol-toml';
import { current } from '../settings.ts';
import {
  HOUSE_RULES,
  SOLO_LEGACY_FILE,
  SOLO_LEGACY_LOCAL_FILE,
  SOLO_LOCAL_FILE,
  soloSettings,
} from '../sidecut-profile.ts';
import type { Report } from './report.ts';

type Pack = { source?: unknown; ref?: unknown; path?: unknown; pack?: unknown };

/** The `[[packs]]` entries in one settings file, or none when it's missing or not TOML. */
function packsIn(root: string, file: string): Pack[] {
  const path = join(root, file);
  if (!existsSync(path)) return [];
  try {
    const packs = (parse(readFileSync(path, 'utf8')) as { packs?: unknown }).packs;
    return Array.isArray(packs) ? (packs.filter((p) => p && typeof p === 'object') as Pack[]) : [];
  } catch {
    return [];
  }
}

/** Whether an entry pins Home's house-rules pack: Home's repo, its packs folder, that pack or all. */
export function pinsHouseRules(p: Pack): boolean {
  if (typeof p.source !== 'string' || !new RegExp(`\\b${HOUSE_RULES.repo}\\b`).test(p.source))
    return false;
  if (typeof p.path !== 'string' || p.path.replace(/\/+$/, '') !== HOUSE_RULES.path) return false;
  const pack = p.pack;
  return (
    pack === undefined ||
    pack === HOUSE_RULES.pack ||
    (Array.isArray(pack) && pack.includes(HOUSE_RULES.pack))
  );
}

const version = (tag: string) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(tag)?.slice(1).map(Number) ?? null;

/** Whether tag `a` is an older release than tag `b`; false when either isn't a version tag. */
function olderTag(a: string, b: string): boolean {
  const x = version(a);
  const y = version(b);
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0);
  return false;
}

/**
 * The sidecut profile's settings advisories: settings still in `solo-workflow.toml`
 * (`SOLO_LEGACY`), and settings that don't pin Home's house-rules pack at the profile's tag or
 * newer (`SOLO_PACKS`). A public repo pins the pack in its gitignored local file, so that file
 * counts when it's present.
 */
export function checkSoloSettings(root: string, report: Report): void {
  if (current().workflow !== 'solo') return;
  const file = soloSettings(root);
  if (!file) return;
  if (file === SOLO_LEGACY_FILE)
    report.add(
      'SOLO_LEGACY',
      SOLO_LEGACY_FILE,
      undefined,
      `Solo's settings are still in ${SOLO_LEGACY_FILE}, which Solo reads for one more release.`,
      'Run `solo config --migrate`, then `--write` once the diff looks right; it moves them to .solo/config.toml.',
    );
  const local =
    file === SOLO_LEGACY_FILE ? [SOLO_LEGACY_LOCAL_FILE, SOLO_LOCAL_FILE] : [SOLO_LOCAL_FILE];
  const pins = [file, ...local].flatMap((f) => packsIn(root, f)).filter(pinsHouseRules);
  const where = `${HOUSE_RULES.repo}'s ${HOUSE_RULES.path}/${HOUSE_RULES.pack}`;
  const how = `A private repo pins it under [[packs]] in ${file}; a public one in ${SOLO_LOCAL_FILE} only, so the private source isn't published. Use source = Home's repo, ref = "${HOUSE_RULES.tag}", path = "${HOUSE_RULES.path}", pack = "${HOUSE_RULES.pack}".`;
  if (pins.length === 0) {
    report.add(
      'SOLO_PACKS',
      file,
      undefined,
      `The Solo settings don't pin the house-rules pack (${where}).`,
      how,
    );
    return;
  }
  const refs = pins.map((p) => (typeof p.ref === 'string' ? p.ref : ''));
  if (refs.every((ref) => olderTag(ref, HOUSE_RULES.tag)))
    report.add(
      'SOLO_PACKS',
      file,
      undefined,
      `The house-rules pack is pinned at ${refs.join(', ')}, older than ${HOUSE_RULES.tag}.`,
      how,
    );
}
