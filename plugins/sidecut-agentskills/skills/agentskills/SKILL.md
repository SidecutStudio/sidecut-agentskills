---
name: agentskills
description: "Routes a request about plugins, skills, MCP servers or plugin repos to the right Agentskills skill. Use when the user wants agent tooling made, fixed, checked or shipped but hasn't said which part. Not for using an installed plugin or configuring someone else's MCP server."
allowed-tools:
  - mcp__plugin_sidecut-agentskills_agentskills__get_house_style
  - mcp__plugin_sidecut-agentskills_agentskills__get_settings
---

# Sidecut Agentskills

Picks the one skill in this plugin that fits the request and hands over to it. Every skill here follows the user's house style: their own guide when their settings name one, starting from Agentskills' own, which `get_house_style` returns. When `get_settings` returns `needs: settings`, the skill you hand over to asks the setup questions before naming or writing anything.

## Pick a skill

| Need | Skill |
| --- | --- |
| A new plugin or a new plugin repo | `agentskills-create-plugin` |
| A new skill, or a skill that triggers badly, runs long or needs evals | `agentskills-write-skill` |
| A new or changed MCP tool, a view drawn in the chat, or a hosted MCP server or managed app connector bundled | `agentskills-build-mcp-server` |
| Something that happens on its own: a hook, a subagent or a CI job | `agentskills-design-workflow` |
| A check of a plugin against the house style, changing nothing | `agentskills-review-plugin` |
| An older plugin brought into the house style without losing anything | `agentskills-rebuild-plugin` |
| A new version released to its marketplace | `agentskills-publish-plugin` |
| Which plugin skills ran, in which host, and whether the log is on | `agentskills-show-usage` |

When the purpose is missing and would change the route, ask before handing over. Follow `server/data/user-input.md` from the loaded plugin root.

When a request spans several, start with the one whose result the others need: `agentskills-create-plugin` before `agentskills-write-skill`, and `agentskills-review-plugin` before `agentskills-rebuild-plugin`.

For work that benefits from visual explanation, read `server/data/visual-reports.md` from the loaded plugin root. When it picks HTML, build the report with `server/data/visual-report-build.md` and the packaged layout and tokens.

## Not this plugin

- Using a plugin that is already installed: follow that plugin's own skills.
- Adding an MCP server to the user's own Claude Code or Codex settings: edit that client's config directly.
- Changes to an app's code, merges and releases of apps: follow that repo's own workflow.

## Done when

The user's request is in the hands of one named skill, or the user knows it belongs outside this plugin.
