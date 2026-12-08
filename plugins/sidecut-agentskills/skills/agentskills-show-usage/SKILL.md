---
name: agentskills-show-usage
description: "Shows which plugin skills ran in Claude Code and Codex, from the local skill log. Use when the user asks which plugin skills get used, on which host, or whether usage is being recorded. Not for changing a plugin's hooks (use `agentskills-add-automation`)."
argument-hint: "[days]"
---

# Show usage

Count the plugin skills that ran over a period, by plugin, skill and host, and say plainly what the log can't show. It covers only plugins that ship the Agentskills skill-log hook, and only skill starts the hook sees.

## Steps

1. Check the switch in this host: the log is on unless `AGENTSKILLS_SKILL_LOG=0` (`SIDECUT_SKILL_LOG=0` for Sidecut-profile plugins), `DO_NOT_TRACK=1` or a CI variable is set. You can't see the other host's settings.
2. Read `~/.agentskills/skill-log.jsonl`, and `~/.sidecut/skill-log.jsonl` too when it exists: Sidecut-profile plugins, this one included, log there. Each line has `time`, `plugin`, `skill` and `host`; lines from plugins on 2.38.0 or later also have `version` and `via` (`skill-tool` or `file-read`). Nothing says whether the user typed the skill. Use the last seven days unless the user names a period.
3. When the switch is on, look for this run's own line: an `agentskills-show-usage` line for this host from the last few minutes. If it's there, recording works in this host; leave it out of every count. If it isn't, recording here is unconfirmed. In Codex that's expected for a skill started by a `$` mention; in Claude Code it means the hook didn't run, unless the user typed the skill as a slash command, which may skip it.
4. For each host, give the newest other line. If one host's newest is days older than the other's, say recording may be off there. A missing file or a host with no lines only means nothing was recorded, not that the log is off.
5. Count runs per plugin, per skill and per host. Count a renamed skill's older lines under its current name, from [renamed-skills.md](references/renamed-skills.md).
6. Name skills that never ran only among the plugin skills loaded in this session, and only for plugins whose loaded root has `hooks/post-tool-use-skill-log.mjs`. Say the list covers this host's plugins only.
7. Say what the log never records: plugins without the hook, plugins synced before Agentskills 2.6.0 in Antigravity, and Codex skills put straight into the prompt by a `$` mention without a file read. Draw no conclusion from their absence.
8. For more than a handful of rows, use `references/visual-reports.md` from the loaded plugin root for a small chart, built with `assets/visual-report/visual-report-build.md`. Open it in the host's local browser view, not an Artifact or other hosted page, unless the user asks.
9. Explain it in a few short lines and name the one thing most worth acting on, such as a recorded skill that never starts or recording that has stopped in one host.

## Rules

Read only: don't edit the log, hooks or settings. Changing a host's settings needs the user's yes. The log holds no prompts, commands or file paths, so the answer can't include them.

## Red flags

- Reports a skill as unused on a host whose skill reads the hook didn't log (0.2.0, 2.6.1, 2.7.0).
- Counts a renamed skill's older lines as a different skill (2.25.0).

## Rationalizations

| What the agent tells itself | What's true |
| --- | --- |
| "No lines, no runs." | The hook once missed the Antigravity CLI's file reads and macOS `/private/var` paths, and once logged Codex as Claude Code. |
| "A quiet week." | Recording may have stopped in that host. Give each host's newest line before reading a gap as no use. |
| "Old lines are a different skill." | Older lines count under the skill's current name. |

## Done when

- [ ] The answer gives the period.
- [ ] It counts by plugin, skill and host, leaving out this run.
- [ ] It says whether recording is confirmed in each host.
- [ ] It says what the log can't see.
