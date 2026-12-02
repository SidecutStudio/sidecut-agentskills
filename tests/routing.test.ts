import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

// A free, offline stand-in for "does the right skill start?". Each skill is a TF-IDF vector over its
// name and description, each request in tests/fixtures/routing.json is scored against every skill by
// cosine similarity, and the right skill has to rank first for at least 95% of requests. A model
// reads more than words, so this can't prove routing works; it catches a description that stops
// saying what its skill is for, and a neighbour's request that a description pulls in.
const FLOOR = 0.95;
const root = join(import.meta.dirname, '..');
const id = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).name as string;
const skillsDir = join(root, 'plugins', id, 'skills');
const STOP = new Set(
  'a an and are as at be by can do does for from get i in into is it its me my of on or our so the this that to up use used uses we what when where which why with without not user users here there now'.split(
    ' ',
  ),
);

/** A request that must reach its skill within `top_k` (default 3), and first for the floor. */
type Positive = { request: string; top_k?: number };
/** A request that belongs to `owner`, a neighbouring skill, and must not rank this skill first. */
type Negative = { request: string; owner: string };
type Fixture = { skills: Record<string, { requests: Positive[]; negatives: Negative[] }> };

function stem(word: string): string {
  return word
    .replace(/'s$/, '')
    .replace(/(?<=..)(ies)$/, 'y')
    .replace(/(?<=...)(ing|ed|es|s)$/, '')
    .replace(/(?<=...)e$/, '');
}

function words(text: string): string[] {
  return (text.toLowerCase().match(/[a-z][a-z']*/g) ?? []).filter((w) => !STOP.has(w)).map(stem);
}

function skillTexts(): Map<string, string> {
  const out = new Map<string, string>();
  for (const skill of readdirSync(skillsDir).sort()) {
    const text = readFileSync(join(skillsDir, skill, 'SKILL.md'), 'utf8');
    const description = text.match(/^description: *"(.+)"$/m)?.[1] ?? '';
    // Only the description's own sentences: its "Not for ... (use x)" clause names other skills.
    const own = description.replace(/Not for [^.]*\./g, '');
    out.set(skill, `${skill.replace(/^[^-]+-/, '').replace(/-/g, ' ')}\n${own}`);
  }
  return out;
}

/** A skill's text with another's description: its own name words stay. */
function withDescription(text: string, from: string): string {
  return `${text.split('\n')[0]}\n${from.split('\n').slice(1).join('\n')}`;
}

/** Every skill ranked for each request, best first. */
function rank(texts: Map<string, string>, requests: string[]): string[][] {
  const tokens = new Map([...texts].map(([k, v]) => [k, words(v)]));
  const df = new Map<string, number>();
  for (const list of tokens.values())
    for (const w of new Set(list)) df.set(w, (df.get(w) ?? 0) + 1);
  const n = tokens.size;
  const idf = (w: string) => Math.log((1 + n) / (1 + (df.get(w) ?? 0))) + 1;
  const vector = (list: string[]) => {
    const v = new Map<string, number>();
    for (const w of list) if (df.has(w)) v.set(w, (v.get(w) ?? 0) + 1);
    for (const [w, tf] of v) v.set(w, tf * idf(w));
    return v;
  };
  const norm = (v: Map<string, number>) =>
    Math.sqrt([...v.values()].reduce((s, x) => s + x * x, 0)) || 1;
  const skills = [...tokens].map(([k, list]) => [k, vector(list)] as const);
  return requests.map((request) => {
    const q = vector(words(request));
    return (
      skills
        .map(([name, v]) => {
          let dot = 0;
          for (const [w, x] of q) dot += x * (v.get(w) ?? 0);
          return [name, dot / (norm(q) * norm(v))] as const;
        })
        // A request that shares no word with a skill doesn't reach it.
        .filter(([, score]) => score > 0)
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([name]) => name)
    );
  });
}

const data = JSON.parse(
  readFileSync(join(import.meta.dirname, 'fixtures', 'routing.json'), 'utf8'),
) as Fixture;
const cases = Object.entries(data.skills).flatMap(([skill, s]) =>
  s.requests.map((p) => ({ ...p, skill })),
);
const negatives = Object.entries(data.skills).flatMap(([skill, s]) =>
  s.negatives.map((m) => ({ ...m, skill })),
);

function firstRate(texts: Map<string, string>) {
  const ranked = rank(
    texts,
    cases.map((c) => c.request),
  );
  const wrong = cases
    .map((c, i) => ({ ...c, got: ranked[i] ?? [] }))
    .filter((c) => c.got[0] !== c.skill);
  return {
    rate: 1 - wrong.length / cases.length,
    wrong: wrong.map((c) => `${c.skill} <- "${c.request}" (ranked ${c.got[0]} first)`),
  };
}

test('every skill has 3 requests, and each negative names a neighbouring skill as its owner', () => {
  const skills = readdirSync(skillsDir).sort();
  expect(Object.keys(data.skills).sort()).toEqual(skills);
  if (skills.length > 1) expect(negatives.length).toBeGreaterThanOrEqual(1);
  for (const [skill, s] of Object.entries(data.skills)) {
    expect(s.requests.length, skill).toBe(3);
    for (const m of s.negatives) {
      expect(skills, skill).toContain(m.owner);
      expect(m.owner, skill).not.toBe(skill);
    }
  }
});

test(`the right skill ranks first for at least ${FLOOR * 100}% of requests`, () => {
  const { rate, wrong } = firstRate(skillTexts());
  expect(rate, wrong.join('\n')).toBeGreaterThanOrEqual(FLOOR);
});

test('every request reaches its skill within its top_k', () => {
  const ranked = rank(
    skillTexts(),
    cases.map((c) => c.request),
  );
  const missed = cases
    .filter((c, i) => !(ranked[i] ?? []).slice(0, c.top_k ?? 3).includes(c.skill))
    .map((c) => `${c.skill} <- "${c.request}"`);
  expect(missed).toEqual([]);
});

test('no negative ranks the skill it must not reach first', () => {
  const ranked = rank(
    skillTexts(),
    negatives.map((m) => m.request),
  );
  const hit = negatives
    .filter((m, i) => ranked[i]?.[0] === m.skill)
    .map((m) => `"${m.request}" ranked ${m.skill} first; it belongs to ${m.owner}`);
  expect(hit).toEqual([]);
});

test('swapping two descriptions fails the floor, so the check measures the descriptions', () => {
  const texts = skillTexts();
  const names = [...texts.keys()];
  if (names.length < 2) return;
  const swaps = names.flatMap((a, i) => names.slice(i + 1).map((b) => [a, b] as const));
  const failing = swaps.some(([a, b]) => {
    const swapped = new Map(texts)
      .set(a, withDescription(texts.get(a) ?? '', texts.get(b) ?? ''))
      .set(b, withDescription(texts.get(b) ?? '', texts.get(a) ?? ''));
    return firstRate(swapped).rate < FLOOR;
  });
  expect(failing).toBe(true);
});
