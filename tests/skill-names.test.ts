import { expect, test } from 'vitest';
import { isSkillName } from '../src/server/scaffold.ts';

// The house style's Names rule: the plugin prefix, then one to five words, at most 64 characters.
test.each([
  ['notes', 'notes'],
  ['notes-find', 'notes'],
  ['notes-find-note', 'notes'],
  ['agentskills-write-skill', 'agentskills'],
  ['home-check-status', 'home'],
  ['solo-prevent-repeat-mistakes', 'solo'],
  ['notes-find-every-old-note', 'notes'],
])('%s is a valid name for prefix %s', (name, prefix) => {
  expect(isSkillName(name, prefix)).toBe(true);
});

test.each([
  ['find', 'notes'],
  ['notes-', 'notes'],
  ['notes-find-every-single-old-note-now', 'notes'],
  [`notes-${'a'.repeat(60)}`, 'notes'],
  ['notes-Find', 'notes'],
  ['other-find', 'notes'],
])('%s is not a valid name for prefix %s', (name, prefix) => {
  expect(isSkillName(name, prefix)).toBe(false);
});
