---
name: agentskills-add-automation
description: "Designs what a plugin does on its own: hooks that run at set moments, subagents it hands work to, and the CI jobs that check it. Use when the user wants something to happen automatically, such as at session start or every time a skill or tool runs, work split across agents, or a plugin check added to CI. Not for a project's own agent rules or a repeated mistake in an app repo, which belong to that repo's own workflow."
allowed-tools:
  - mcp__plugin_sidecut-agentskills_agentskills__get_house_style
  - mcp__plugin_sidecut-agentskills_agentskills__get_settings
---

# Add automation

Produces the smallest mechanism that makes the behavior happen every time, in the plugin where it belongs.

## Before you start

- Call `get_settings` and say in one line which settings you're applying. If it returns `needs: settings`, ask its questions together and once, never answering them yourself, and save the answers with `save_settings` before naming or writing anything. If it returns `new_settings`, ask about them all in one question with each default recommended when the task would use one, and save the answers, a kept default included, so they're never asked again. In an existing repo, its `.agentskills.json`, or its manifests without one, says whose it is. "The house style" means the user's: their own guide when the settings name one, starting from Agentskills' own in `get_house_style`.
- Identify what should happen, when and what the user sees. Ask only about missing choices that change the workflow or its effects. Follow `references/user-input.md` from the loaded plugin root.
- Read the "Hooks" and "Usage log" sections of `get_house_style`.

## Steps

1. Pick the mechanism from the table below, choosing the first row that works. For setup, repair or project guidance workflows, follow [setup-workflows.md](references/setup-workflows.md).
2. Build it:
   - **Skill step:** add the step with `agentskills-write-skill`.
   - **Hook:** follow [hooks.md](references/hooks.md).
   - **Subagent:** follow [subagents.md](references/subagents.md).
   - **CI job:** add a step or job to `.github/workflows/check.yml` and, when it gates merges, its job name to the repo's required checks: the release script's list, and the branch rules on GitHub.
3. Add a test that fails without the change: a hook test that pipes sample input into the script, or a CI step that runs a command a test already covers.
4. Run `npm run check`, then try it in a `--plugin-dir` session.

| Need | Mechanism |
| --- | --- |
| The agent does something as part of a task | A step in the skill |
| Something runs at a fixed moment no matter what the agent decides | A hook |
| A self-contained job that needs its own context or a narrower tool set | A subagent |
| A check that has to pass before a merge | A CI job |

Use `references/visual-reports.md` from the loaded plugin root when a flow or architecture diagram clarifies the mechanism. Show roles, permission boundaries and failure paths. Keep proposed behavior distinct from observed behavior.

## Rules

- A hook is never a safety boundary; when it fails or is missing, everything carries on.
- Every hook has a timeout of 5 seconds or less and makes no network calls.
- Every hook and subagent works in both Claude Code and Codex: register hooks in both hook files, and ship each subagent's Codex profile with `npm run build`.
- CI follows the template for the repo's CI mode and pins every action by SHA.

## Red flags

- Writes a hook that decides by parsing shell commands instead of words or recorded state (2.13.0).
- Writes a prompt hook that acts on text the user didn't type, such as a quoted report (2.13.0).
- Writes hook work that grows faster than its input (2.13.0).
- Lets a plugin's subagents run `codex` or `claude`, or read `~/.codex` and `~/.claude` (2.11.0).
- Expects a changed hook to apply in the session that changed it (2.1.1).

## Rationalizations

| What the agent tells itself | What's true |
| --- | --- |
| "Match the merge command and its wrappers." | Three reviews in a row each found another shell form, so the fixes never converged. |
| "The slash command is in the prompt." | A session was told it hadn't loaded a skill because a peer's quoted report named it. |
| "Prompts are short." | A pasted megabyte line took over three seconds against the five-second hook limit. |
| "Subagents are read-only." | A reviewer printed a live token from the real Codex config; a hook now refuses it. |
| "It's saved." | Both hosts read hooks when a session starts, so start a new session after a change. |

## Resolve workflow problems

- **A hook never fires:** check its event and matcher in `hooks.json` or `codex-hooks.json`, then run the script by hand with sample input. In Codex, check the user has trusted the plugin's hooks.
- **A hook slows every session:** move the work into a skill step or a CI job.
- **A CI job queues for a long time:** read the queued job's runner labels and the repo's runner settings on GitHub.

## Done when

- [ ] The behavior happens in a real session or CI run.
- [ ] A test covers it.
- [ ] `npm run check` passes.

## References

| Read | When |
| --- | --- |
| [setup-workflows.md](references/setup-workflows.md) | Designing diagnostics, repair, context packs or docs maintenance |
| [hooks.md](references/hooks.md) | Adding or changing a hook |
| [subagents.md](references/subagents.md) | Adding or changing a subagent |
