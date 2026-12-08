# Descriptions that trigger

Read this when writing or fixing a skill's description. The host reads every installed skill's description to decide which one to load, so the description is the only part that decides whether a skill runs.

## Shape

A description has three sentences in a fixed order.

1. What the skill does for the user in their own words, starting with a third-person verb: "Writes", "Checks", "Publishes". This sentence also becomes the README row (when present) and the Codex summary.
2. "Use when" followed by the situations, in the words a user would type: "ship it", "fires too often", "a new plugin".
3. "Not for" followed by the closest requests that belong elsewhere, each with the skill that owns it in parentheses when that skill is in the same plugin.

Keep the whole description at 400 characters or fewer. A longer one usually repeats the body.

## Choosing the words

- Lead with what the skill does for the user in their own words, then when to use it.
- Keep machinery words (`worktree`, `MCP`, `manifest`, `CI`, `trace`, `harness`, `orchestration`, `pipeline`, `lifecycle`, `workflow`), stock fillers (`seamless`, `production-grade`, `powerful`, `robust`) and counts of tests, pull requests, skills or tools out of the first sentence. Mention internals later only if routing needs them.
- Name the result, not the method: "Creates a plugin repo ready for both hosts", not "Runs the manifest scaffolder".
- List every job the body handles in "Use when", in the words a user would type for it. A job the body covers but the description leaves out is a job the skill won't be opened for.
- Never let "Not for" exclude a job this skill handles. "Not for cleanup itself" on a skill that informs cleanup sends agents away from both skills.
- Each trigger situation is a short phrase separated by commas, with no comma before the final "or".
- Leave out anything that is true of every skill, such as "follows the house style".

Example:

- **Machinery first:** `"Scaffolds Claude Code and Codex manifests, MCP files and CI workflows."`
- **Outcome first:** `"Creates a new plugin repo ready to install in Claude Code and Codex."`

## Fixing a description

| Symptom | Change |
| --- | --- |
| Fires on a near miss | Add that request to "Not for" with the skill that owns it |
| Never fires | Add the user's own phrasing to "Use when" |
| Never fires for one job the body handles | Add that job's phrasing to "Use when" and check "Not for" doesn't exclude it |
| Two skills fire together | Give each a "Not for" that names the other |
| Fires for an unrelated topic | Remove broad words such as "tooling" from "Use when" |

After each change, rerun the trigger evals for every skill in the plugin, since descriptions compete with each other.
