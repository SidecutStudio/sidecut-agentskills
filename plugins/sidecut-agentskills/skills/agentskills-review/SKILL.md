---
name: agentskills-review
description: "Reviews a plugin repo against the house style, listing what breaks it most serious first without changing anything. Use when the user asks for a plugin review, asks whether a plugin is ready to publish or ready to release, or another agent changed one. Not for fixing what it finds unless asked, or for reworking a whole plugin (use `agentskills-rebuild`)."
allowed-tools:
  - mcp__plugin_sidecut-agentskills_agentskills__check_plugin
  - mcp__plugin_sidecut-agentskills_agentskills__get_house_style
  - Bash(npm run style)
  - Bash(claude plugin validate *)
  - mcp__plugin_sidecut-agentskills_agentskills__get_settings
---

# Review

Produces a short report of everything in a plugin repo that breaks the house style or won't load, with a fix for each.

## Steps

1. Call `check_plugin` with the repo's absolute path. Each problem comes with a code, a file and line, and a fix.
2. Run `claude plugin validate --strict plugins/<plugin-id>` for the problems Claude Code itself would reject.
3. Call `get_settings`; review against the user's house style when the settings name their own guide, starting from Agentskills' own. Read the rows marked review in `get_house_style` and check those by reading the files: voice, sentence length, link text, transport, explicit timeouts on network/subprocess calls, pinned versions/SHAs, eval coverage (`evals/`), CHANGELOG and version sync across manifests, and the rest. Check that nothing in the repo writes a SKILL.md, such as a script or a test that regenerates the skills from code.
4. Check README openings and skill descriptions: warn when a README opens with a table or a list of guarantees before saying what the plugin is, and warn when a skill description's first line leads with machinery (`worktree`, `MCP`, `manifest`, `CI`, `trace`, `harness`, `orchestration`, `pipeline`, `lifecycle`, `workflow`, `seamless`, `production-grade`, `powerful`, `robust`, or counts).
5. Read the skills as a set, then next to two of the user's other plugins in the same marketplace. Report what this one does differently that the others agree on: the shape of each skill, failure handling said once or pasted into every skill, steps that are paragraphs, a missing usage log. `check_plugin` passes a plugin that differs from its siblings this way, so this reading is the only check of it. Compare every pair of the plugin's skills by job: when one request a user would type could start either, such as summarizing the week and a digest of the last seven days, report the pair, since `SKILL_OVERLAP` catches only shared wording.
6. In a public repo, run the README's install steps from a throwaway `CLAUDE_CONFIG_DIR` and `CODEX_HOME`, then delete both. For unmerged work, add the marketplace from the local checkout's path instead of `<org>/<repo>`, which serves `main`. A step that fails, or needs a marketplace the public can't reach, won't work; if the steps can't run, say which host went unproven.
7. Sort the findings into three groups, most serious first:
   - **Won't load or work:** validator errors, a server that doesn't start, a stale bundle, a missing manifest.
   - **Breaks the house style:** every other blocking `check_plugin` problem.
   - **Warnings:** `check_plugin` advisories, README openings that start with a table or list of guarantees before saying what the plugin is, skill description lines that lead with machinery, skill Reply sections that open with a path, tool, command or PR number, review-only rows that don't hold, and sibling differences, each with the file and a suggested fix. Report wording and opening findings as warnings, never blocks.
8. When someone else will act on the review, or it's about to ship, take the change's review level from the repo's own workflow, or standard when it sets none. At light, go to step 9. At standard, also start a general subagent with `references/reviewer-agent.md` from the loaded plugin root as its prompt, then the repo, its commit and what changed, on a cheaper model, `sonnet` unless the project's `review_model` says otherwise; at deep, on your own model. Ask it for problems with evidence, not a general opinion. Merge its findings into the groups, dropping duplicates.
9. Write the one-line verdict: ready to publish (noting any warnings), or the number of blocking problems left.
10. Choose the format with the test in `references/visual-reports.md` from the loaded plugin root. When it calls for HTML, build the three groups and the verdict as an HTML report with `assets/visual-report/visual-report-build.md`, saved outside the reviewed repo, and give the verdict and the top three problems in chat. Otherwise write the groups and the verdict in chat.
11. When fixes, a full `agentskills-rebuild` (for widespread layout or house-style drift), keep-list entries (`agentskills.keep`, or `sidecut.keep` in older and Sidecut repos) or a rerun remain, ask about them last, as one question following Offer follow-ups in `references/user-input.md` from the loaded plugin root. Change nothing until the user picks one.

## Rules

- Leave the reviewed repository unchanged. When the user asks for fixes, make them, run `npm run check`, and report what changed.
- Report each problem once, even when the checker finds it in both copies of a file.

## Red flags

- Approves a shortened guide or skill without finding each old rule in the new text (review, 2.24.0).
- Lets the reviewer run `codex` or `claude` against the owner's real config instead of a throwaway one (2.11.0).
- Reports a rule break where the house style allows an exception, such as a product naming its own results view (2.7.0).
- Calls the plugin clean because `check_plugin` came back clean (0.9.1).
- Passes two skills that do one job in different words, a week's summary and a seven-day digest, in both versions it reviewed (2.27.0).

## Rationalizations

| What the agent tells itself | What's true |
| --- | --- |
| "Tests pass, so nothing was lost." | No test guarded the four rules a shortened guide dropped; only a line-by-line read caught them. |
| "I need to see the installed MCP list." | `codex mcp list` against the real config printed a live token. Use a throwaway `CODEX_HOME` and `CLAUDE_CONFIG_DIR`. |
| "The rule says visual report." | A product with its own results viewer may name that view for its comparisons. |
| "The checker found only one problem." | A checker rule can miss a case, and a stale `node_modules` can pass a check that CI fails (`REPO_CHECKER_VERSION`). |

## Done when

- [ ] The user has the three groups, in the format step 10 chose.
- [ ] Each problem has its file and its fix.
- [ ] The one-line verdict is given.
- [ ] Any follow-ups are offered as a question.
