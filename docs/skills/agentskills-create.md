# Create

## What it does

Sets up a new plugin repo from the Agentskills template, with the owner, name and marketplace from your saved settings. Its first commit passes its checks, and the plugin loads in Claude Code, Codex and Antigravity.

## When to reach for it

- "make me a new plugin for meeting notes"
- "start a new repo for our agent tools"
- "package this as a plugin i can put in our marketplace"

Not for changing a plugin you already have: that's `agentskills-write-skill` or `agentskills-rebuild`.

## It's working if

- It asks the setup questions once, before naming anything, and never answers them itself.
- `npm run check` passes in the new repo, and its status skill answers with the plugin's version.
- Nothing is installed into your own Claude Code: the plugin loads for one session only.
