import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';

test('installed house style exposes visual reports without a source checkout', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'agentskills-visual-'));
  try {
    const plugin = join(scratch, 'plugin');
    cpSync(join(import.meta.dirname, '../plugins/sidecut-agentskills'), plugin, {
      recursive: true,
    });
    const messages = [
      {
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-06-18',
          capabilities: {},
          clientInfo: { name: 'test', version: '1' },
        },
      },
      { method: 'notifications/initialized' },
      {
        id: 2,
        method: 'tools/call',
        params: { name: 'get_house_style', arguments: { section: 'Visual reports' } },
      },
    ];
    const result = spawnSync('node', [join(plugin, 'scripts/server.mjs')], {
      cwd: scratch,
      input: `${messages.map((message) => JSON.stringify({ jsonrpc: '2.0', ...message })).join('\n')}\n`,
      encoding: 'utf8',
      timeout: 10_000,
    });
    expect(result.error).toBeUndefined();
    const replies = result.stdout
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
    const reply = replies.find((message) => message.id === 2);
    expect(reply.result.isError).not.toBe(true);
    expect(reply.result.content[0].text.startsWith('## Visual reports')).toBe(true);
    expect(reply.result.content[0].text).toContain('[visual-reports.md](visual-reports.md)');
    const data = join(plugin, 'assets/visual-report');
    const html = readFileSync(join(data, 'visual-report.html'), 'utf8');
    const css = readFileSync(join(data, 'visual-report.css'), 'utf8');
    expect(html).toContain('Agentskills report layout example');
    for (const [, filename] of css.matchAll(/url\("([^"\n]+)"\)/g)) {
      expect(readFileSync(join(data, filename ?? '')).length).toBeGreaterThan(0);
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});

test('the format choice loads alone and points at the build guide', () => {
  const plugin = join(import.meta.dirname, '../plugins/sidecut-agentskills');
  const choose = readFileSync(join(plugin, 'references/visual-reports.md'), 'utf8');
  const build = readFileSync(join(plugin, 'assets/visual-report/visual-report-build.md'), 'utf8');
  expect(choose).toContain('## Choose the format');
  expect(choose).toContain('## Match the material');
  expect(choose).toContain(
    '[visual-report-build.md](../assets/visual-report/visual-report-build.md)',
  );
  expect(choose).not.toContain('## Build the report');
  for (const heading of [
    '## Build the report',
    '## Use the shared design',
    '## Use the shared voice',
    '## Verify the result',
  ])
    expect(build).toContain(heading);
  expect(build).toContain('[visual-reports.md](../../references/visual-reports.md)');
  expect(build).toContain('visual-report.css');
});

test('the shorter user-input guide keeps the phrases host behaviour depends on', () => {
  const references = join(import.meta.dirname, '../plugins/sidecut-agentskills/references');
  const guide = readFileSync(join(references, 'user-input.md'), 'utf8');
  for (const phrase of [
    'AskUserQuestion',
    'request_user_input',
    'ask_question',
    'completed chat turn first',
    'cannot satisfy a separate plan approval',
    '## Offer follow-ups',
    // Codex Default mode asks for required input and authorization in chat.
    'In Default mode, use it only for optional questions',
    // Gemini/Antigravity authorization and same-turn follow-ups go in chat.
    'Ask yes/no confirmations and authorization in a short chat question',
    'including Gemini/Antigravity when the result shows in the same turn',
    'Stay in the active host mode and keep refusals',
    // Silence never authorizes, and an unanswered follow-up runs nothing.
    'A default, a dismissal, silence or elapsed time grants nothing',
    'A follow-up offer with no answer runs nothing',
    'never treat a recommendation as permission',
    'ask yes or no for a single one',
    'review-only and read-only work included',
    'With no decision to make now, give a recommendation directly',
    "when the only next step is the user's own, end with the result",
    'a release or any other outside effect',
  ])
    expect(guide).toContain(phrase);
  expect(guide.split(/\s+/).length).toBeLessThan(450);
});
