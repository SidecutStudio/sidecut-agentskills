# Show usage

## What it does

Tells you which plugin skills actually ran over the last week, or a period you name, split by plugin, skill and host. It also says whether usage is being recorded in each host, and what the log can't see.

## When to reach for it

- "which of my plugin skills do people actually use"
- "is usage logging working in codex"
- "show skill usage for the last 30 days"

Not for changing a plugin's hooks, the usage log hook included: that's `agentskills-add-automation`.

## It's working if

- The counts leave out the run you just started, and a renamed skill's history counts under its current name.
- Each host is marked confirmed, unconfirmed or possibly off, with its newest line.
- It only reads: no log line, hook or setting is changed.
