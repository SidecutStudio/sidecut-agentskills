import { expect, test } from 'vitest';
import { isSkillName } from '../plugins/sidecut-agentskills/server/src/scaffold.ts';

// The house style's Names rule: the plugin prefix, then one plain word, or up to 3 when one won't do.
test.each([
  ['notes', 'notes'],
  ['notes-find', 'notes'],
  ['notes-find-note', 'notes'],
  ['agentskills-write-skill', 'agentskills'],
  ['home-check-status', 'home'],
])('%s is a valid name for prefix %s', (name, prefix) => {
  expect(isSkillName(name, prefix)).toBe(true);
});

test.each([
  ['find', 'notes'],
  ['notes-', 'notes'],
  ['notes-find-every-old-note', 'notes'],
  ['notes-Find', 'notes'],
  ['other-find', 'notes'],
])('%s is not a valid name for prefix %s', (name, prefix) => {
  expect(isSkillName(name, prefix)).toBe(false);
});
