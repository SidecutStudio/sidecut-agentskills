---
name: agentskills-write-skill
description: "Writes one skill for a plugin, new or rewritten, that triggers on the right requests and follows the house style. Use when the user wants a new skill, a skill that fires too often or not at all, a long SKILL.md cut down, or evals for a skill. Not for a whole new plugin (use `agentskills-create`) or MCP tools (use `agentskills-build-server`)."
allowed-tools:
  - mcp__plugin_sidecut-agentskills_agentskills__check_plugin
  - mcp__plugin_sidecut-agentskills_agentskills__get_house_style
  - mcp__plugin_sidecut-agentskills_agentskills__get_settings
---

# Write skill

Produces one skill folder that passes `check_plugin` and has trigger evals that prove when it fires and when it stays quiet.

## Before you start

- Call `get_settings` and say in one line which settings you're applying. If it returns `needs: settings`, ask its questions together and once, never answering them yourself, and save the answers with `save_settings` before naming or writing anything. If it returns `new_settings`, ask about them all in one question with each default recommended when the task would use one, and save the answers, a kept default included, so they're never asked again. In an existing repo, its `.agentskills.json`, or its manifests without one, says whose it is. "The house style" means the user's: their own guide when the settings name one, starting from Agentskills' own in `get_house_style`.
- Derive the outcome, three triggers, two near misses and the acceptance check from the request and existing materials. Ask only about gaps that would change the skill or its checks. Follow `references/user-input.md` from the loaded plugin root.
- When writing a skill that teaches writing (copy, docs, READMEs or messages), read [writing-skills.md](references/writing-skills.md) and ask for the user's own reference pages and saved verdicts (such as a repo voice file and their `voice` setting) before writing.
- Read the "Skill folder", "Skill frontmatter" and "SKILL.md layout" sections of `get_house_style`.
- For a rewrite, read the old skill only to list what it covers. Write the new text from that list; don't copy sentences, headings or layout.

## Steps

1. For a new skill, call `add_skill` with the plugin folder, a name from the house style's Skill and Skill name fit rows (the prefix, then the phrase a user would say for the job) and the one-sentence summary. It writes `SKILL.md`, `agents/openai.yaml` and starter cases when the repo owns its evals. For the router a plugin needs once it has 4 or more other skills, pass the prefix alone as the name; it writes a router skeleton.
2. Write the description: the summary, then "Use when" with the trigger situations, then "Not for" with the near misses and the sibling skill that handles each one. Name every job the body handles in "Use when", and never exclude one in "Not for". Follow [descriptions.md](references/descriptions.md).
3. Write the body around the actual work. Put constraints and recovery beside the relevant steps, and make completion verifiable when proof matters. Use only headings that help. When the skill wraps an action in a checked command, name the plain commands it replaces and forbid them. When it also handles a smaller job, say near the top which section a request for only that job goes straight to.
4. Move anything the agent only needs sometimes into `references/`, one topic per file, and add a row for it to the References table saying when to read it. For a skill that teaches writing, ship its fill-in templates and worked examples as `references/`, written as the plugin's own, recording only the repo's own decisions. When a pattern comes from an outside skill, or the skill packages framework or domain guidance, follow [writing-skills.md](references/writing-skills.md): it becomes the skill's own rule and example, and names and links no outside source.
5. Update `agents/openai.yaml` so its title, summary and starter prompt match the new H1 and description.
6. When the repo keeps `docs/skills/`, fill in the skill's page, which `add_skill` starts. When it has `tests/fixtures/routing.json`, give the skill three requests a user would type and a negative owned by a neighbouring skill, and run `npm test`; fix a miss in the description, not the request.
7. Tailor the starter cases and cover each trigger request and near miss. Then try each job phrase on a second, cheaper host with Agent Issue. Follow [evals.md](references/evals.md).
8. Run `npm run style`, fix every problem it names, then run the free evals: `npm run eval` with no flags. A run with `--auth`, `--agents` or `--runner claude` uses model credits or plan usage; tell the user that in one line and run it only once they say yes.

When choosing the output format, read `references/visual-reports.md` from the loaded plugin root. For skills that benefit from visual outputs, write the procedure and package its needed assets with that plugin. Preserve any other product's own design. Don't require another installed plugin or a maintainer checkout.

Keep the skill instructions in Markdown.

## Rules

- A step tells the agent what to do; background and explanation go in references.
- Write SKILL.md by hand as the skill's source. When an MCP prompt or a command needs the same instructions, have it read the file; never generate the skill from code.
- Say shared text once: failure handling or rules two skills both need go in one guide under the plugin's `references/` that each points to.
- Name other skills in backticks and tools by their exact names. `check_plugin` fails on a skill or tool that doesn't exist.
- Never put a version number or a date into a skill, except the release a Red flag ends with. Say how to check the current version instead.

## Red flags

- Writes a "Use when" that leaves out a job the body handles, or a "Not for" that excludes one (2.21.0).
- Wraps an action in a checked command and leaves the plain commands it replaces unnamed and allowed (2.21.0).
- Shortens a shared guide or skill and drops a rule that no test guarded (review, 2.24.0).
- Pastes the same rule or failure list into several skills instead of one shared file (2.4.0).
- Names a read-only tool of its own plugin, even in a failure section, without listing it in `allowed-tools` (2.7.0).
- Starts a paid eval run before the user knew it would spend (2.38.0).

## Rationalizations

| What the agent tells itself | What's true |
| --- | --- |
| "Step 8 says run the evals." | Outside the Sidecut profile `npm run eval` used to start Claude Code's plugin eval, and about $6.80 ran before the user asked whether it was paid. |
| "The body covers that job." | A job missing from "Use when" never opens the skill: a request to clean up merged branches opened none. |
| "The agent will use the helper." | An agent found a safe branch with the checked command, then deleted it with `git branch -D`. |
| "Same rules, fewer words." | A shortened guide lost four rules no test guarded, and only a line-by-line read caught them. Tests now assert each rule. |
| "Each skill should be self-contained." | One rule pasted into nine skills used up words that two skills needed. |
| "It's only mentioned in the failure section." | Every tool the skill names needs its `allowed-tools` line, and the checker can miss one. |

## Fix validation failures

- **The skill fires on a near miss:** make the "Not for" clause name that request and the skill that owns it, then rerun its eval.
- **The skill never fires:** put the words the user would say into "Use when", then rerun the trigger evals.
- **SKILL.md passes 200 lines:** move the longest explanation into a reference file.
- **`SKILL_LONG_STEP` or `SKILL_REPEATED_TEXT`:** split the step under a heading that names the work, or move the repeated block into one shared file and point to it.

## Done when

- [ ] `npm run style` reports no problems for the skill.
- [ ] Every trigger eval passes.
- [ ] Every near-miss eval passes.
- [ ] The skill's page and routing requests are filled in, and `npm test` passes, when the repo keeps them.

## References

| Read | When |
| --- | --- |
| [writing-skills.md](references/writing-skills.md) | Writing a skill that teaches writing, drafting READMEs and plugin copy, turning a pattern seen elsewhere into the skill's own guidance, or packaging domain-specific guidance |
| [descriptions.md](references/descriptions.md) | Writing or fixing a description |
| [evals.md](references/evals.md) | Adding or running trigger evals, on Claude Code and on a second host |
