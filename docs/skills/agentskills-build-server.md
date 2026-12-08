# Build server

## What it does

Builds the tools your plugin's MCP server offers, or connects your plugin to a hosted server or app. Agents pick the right tool, and it works the same in Claude Code, Codex and Antigravity.

## When to reach for it

- "add a tool that lists open invoices"
- "the agent keeps picking the wrong tool"
- "bundle our hosted mcp server as an app in codex"

Not for the steps an agent follows in a skill: that's `agentskills-write-skill`.

## It's working if

- Sign-in is tried through each host itself, in an isolated profile, never your real one.
- The report says which version, sign-in and views were actually tried, and names anything left unverified.
- The repo's checks pass and the agent picks the tool in a session that needs it.
