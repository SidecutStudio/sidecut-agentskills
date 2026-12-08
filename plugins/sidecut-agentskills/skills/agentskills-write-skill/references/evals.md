# Trigger evals

Read this when adding or running evals that prove a skill fires on the right requests. Claude Code runs them with `claude plugin eval`, once with the plugin and once without it, and reports the difference.

## Where they live

Each case is a folder in the repository-root `evals/` folder, outside the installed plugin. A skill's cases are named `<skill>-<what>`, such as `write-new`, and cases that the skill under test should leave to another route are named `negative-<what>`. A case holds `prompt.md` and a `graders/` folder. Every skill has at least one trigger case.

## Starter cases

Read `assets/eval-examples/` from the loaded plugin root for the portable cases and schema.

- Use `plugin-status.json` and `other-plugin-status.json` to test whether a plugin's status skill stays quiet when the request names another plugin.
- Use `export-week-notes.json` and `summarize-one-note.json` to test two intents over the same three notes: the export skill's request, and a near miss that a neighbouring skill owns. A scaffolded `<prefix>-export` skill gets both cases, the second as `negative-<prefix>-export-summarize-one-note`. Their `case.yaml` names a setup script that stages the identical notes for each run. Run this pair with `--scaffold` after reviewing the setup script.
- For other skills, revise the generated trigger prompt into a request a user would make. Use the export pair as a pattern for writing a near miss with the same starting context and a different intent.
- Open the remaining JSON cases for examples of an approval boundary, a recap, or an instruction inside an input file. Keep expected outcomes and grader notes out of the agent's prompt. Use workspace or tool evidence for checks that depend on edits or attempted actions.

If `evals-source.json` owns the repo's cases, add them at their source and sync the copy.

## A trigger case

`prompt.md` holds frontmatter, then the request exactly as a user would type it:

```markdown
---
tags: [trigger]
runs: 1
max_turns: 6
allowed_tools: [Read, Glob, Grep, Skill]
---
I keep pasting the same release checklist into chat. Turn it into a skill.
```

`graders/skill-fired.md` passes when the skill ran:

```markdown
---
type: tool_used
tool: Skill
input_match: "<plugin-id>:agentskills-write-skill"
min: 1
arm: with-only
---
```

`input_match` is a regular expression searched in the tool's input, so it also matches any longer skill name that starts the same way. For the router, whose name starts every other skill's name, anchor it on the closing quote:

```markdown
input_match: '"skill"\s*:\s*"<plugin-id>:<prefix>"'
```

## A near-miss case

Use the same `prompt.md` shape with `tags: [negative]` and the close request that belongs elsewhere. Its grader sets `min: 0`, `max: 0` and `arm: both`. Set `input_match` to the fully qualified skill that should stay quiet, or match the plugin namespace when no skill should run.

## Running them

```bash
npm run eval -- --case "<skill>-*"                    # free: stand-ins prove the graders
npm run eval -- --case "<skill>-*" --auth login       # spends: also Claude Code, on its plan
```

`npm run eval` runs `sidecut-eval`, which runs the cases in Agent Issue in every profile: with no `--auth` only free stand-ins run, which prove each `tool_used` grader passes on the right skill and fails on the wrong one, with no model. `--auth login` or `--auth api-key` adds agent cells once that free run is clean; `--agents codex,agy` adds those hosts. Only `--runner claude`, given by name, stages the plugin and cases in a temporary folder and runs Claude Code's own plugin eval, which takes its own options such as `--ablation none`. Reports go in the ignored repository folder `eval-results/`. Agent cells and `--runner claude` use model credits or plan usage: say so in one line and run them only once the user says yes.

Run every case after changing any description in the plugin. A case that fails twice in a row is a description problem; fix it with [descriptions.md](descriptions.md).

## On a second host

Claude Code's cases don't show whether other agents open the skill. Try each job phrase from the description on a cheaper agent, such as agy, with Agent Issue: write the definition with `sidecut-agent-issue:agent-issue-write-definition` and run it with `sidecut-agent-issue:agent-issue-start-run`. The description is what's under test, so keep the skill's name out of the prompt.

- Pair a plain prompt with a near miss that should leave the skill quiet, and compare the same agent with and without the plugin.
- Give each definition its own fixture repo. Agents that share a folder read the other fixtures and their answers.
- Add two free `command` variants, one giving the right answers and one the wrong ones, and run them before any paid run to prove the graders pass and fail as they should.
- Cap every agent with `maxTurns` and `maxTokens`. Uncapped Gemini CLI sessions have run about 1M tokens each.
- Read the cells, not just the pass rate: an agent can pass on plain commands without opening the skill at all.
