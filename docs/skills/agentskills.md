# Sidecut Agentskills

## What it does

You say what you want done to a plugin, a skill or an MCP server, and it picks the one Agentskills skill for that job and hands over. When the request belongs outside this plugin, it says so instead.

## When to reach for it

- "i want to make a plugin for my team's notes, where do i start"
- "something's off with my plugin, can you help"
- "help me set up agent tooling for this repo"

Not for a job you can already name: ask that skill directly, such as `agentskills-review` for a review.

## It's working if

- One named skill takes over the request and its own steps run, not only the router's.
- It asks what the result is for only when the answer would change the route.
- A request that belongs elsewhere, like adding a server to your own Claude Code settings, is pointed there and not handled here.
