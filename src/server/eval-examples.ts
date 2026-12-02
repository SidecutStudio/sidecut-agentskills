import exportWeekNotes from '../../plugins/sidecut-agentskills/assets/eval-examples/export-week-notes.json' with {
  type: 'json',
};
import otherPluginStatus from '../../plugins/sidecut-agentskills/assets/eval-examples/other-plugin-status.json' with {
  type: 'json',
};
import pluginStatus from '../../plugins/sidecut-agentskills/assets/eval-examples/plugin-status.json' with {
  type: 'json',
};
import summarizeOneNote from '../../plugins/sidecut-agentskills/assets/eval-examples/summarize-one-note.json' with {
  type: 'json',
};
import { escapeRegExp } from './settings.ts';

type EvalFiles = Map<string, string>;
type Fixture = {
  input: { prompt: string; files?: Record<string, string> };
  grading: { kind: string }[];
};

function shellString(text: string): string {
  return "'" + text.replaceAll("'", "'\\''") + "'";
}

/** Adapt just the routing check. The portable rubric stays with the fixture. */
function triggerCase(name: string, fixture: Fixture, operand: string): EvalFiles {
  const routing = fixture.grading.find(
    ({ kind }) => kind === 'skill-used' || kind === 'skill-quiet',
  );
  if (!routing) throw new Error(`Fixture for ${name} has no routing check.`);
  const positive = routing.kind === 'skill-used';
  // Match the entire JSON skill value, including the closing quote for routers.
  const match = `"skill"\\s*:\\s*"${escapeRegExp(operand)}"`;
  const files: EvalFiles = new Map([
    [
      'prompt.md',
      `---\ntags: [${positive ? 'trigger' : 'negative'}]\nruns: 1\nmax_turns: 6\nallowed_tools: [Read, Glob, Grep, Skill]\n---\n${fixture.input.prompt}\n`,
    ],
    [
      `graders/${positive ? 'skill-fired' : 'no-skill'}.md`,
      `---\ntype: tool_used\ntool: Skill\ninput_match: '${match}'\n${positive ? 'min: 1\narm: with-only' : 'min: 0\nmax: 0\narm: both'}\n---\n`,
    ],
  ]);
  if (fixture.input.files) {
    files.set(
      'case.yaml',
      `schema_version: "1.0"\nname: ${name}\ncontext:\n  scaffold_script: ./setup.sh\n`,
    );
    files.set(
      'setup.sh',
      Object.entries(fixture.input.files)
        .map(([file, contents]) => `printf '%s' ${shellString(contents)} > ${shellString(file)}\n`)
        .join(''),
    );
  }
  return files;
}

/**
 * The status skill's starter evals. A plugin made before 2.25.0 calls that skill
 * `<key>-check-status`, so sync passes its name in.
 */
export function pluginStarterEvals(
  id: string,
  key: string,
  displayName: string,
  skill = `${key}-status`,
) {
  const operand = `${id}:${skill}`;
  const alternatePrompt = /calendar/i.test(displayName)
    ? otherPluginStatus.input.prompt.replace(
        'calendar plugin’s scheduling',
        'mail plugin’s messaging',
      )
    : otherPluginStatus.input.prompt;
  return new Map([
    [
      `${skill}-trigger`,
      triggerCase(
        `${skill}-trigger`,
        {
          ...pluginStatus,
          input: { prompt: pluginStatus.input.prompt.replace('the export plugin', displayName) },
        },
        operand,
      ),
    ],
    [
      'negative-unrelated',
      triggerCase(
        'negative-unrelated',
        { ...otherPluginStatus, input: { prompt: alternatePrompt } },
        operand,
      ),
    ],
  ]);
}

/**
 * The export examples use a real export skill: a request for it and a near miss a neighbouring skill
 * owns, over the same notes. Other skills get a first prompt based on what they do.
 */
export function skillStarterEvals(id: string, key: string, skill: string, action: string) {
  const operand = `${id}:${skill}`;
  const name = `${skill}-trigger`;
  if (skill === `${key}-export`) {
    const negative = `negative-${skill}-summarize-one-note`;
    return new Map([
      [name, triggerCase(name, exportWeekNotes, operand)],
      [negative, triggerCase(negative, summarizeOneNote, operand)],
    ]);
  }
  return new Map([
    [
      name,
      triggerCase(
        name,
        {
          input: { prompt: `Can you ${action.replace(/\.$/, '')}?` },
          grading: exportWeekNotes.grading,
        },
        operand,
      ),
    ],
  ]);
}
