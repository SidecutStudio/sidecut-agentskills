# Add automation

## What it does

Makes something happen on its own in your plugin: a hook at a set moment, a subagent that takes a job, or a CI check before a merge. It picks the smallest of those that works every time and adds a test for it.

## When to reach for it

- "run a check every time the agent edits a skill file"
- "hand the review to a separate agent"
- "add the plugin check to ci so prs can't merge without it"

Not for a step the agent takes as part of a task: that's `agentskills-write-skill`.

## It's working if

- The behavior shows up in a real session or CI run, and a test fails without it.
- A hook decides from what you typed or from recorded state, never by parsing shell commands, and finishes well inside five seconds.
- Hooks and subagents work in both Claude Code and Codex.
