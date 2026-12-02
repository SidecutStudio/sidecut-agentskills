# Review

## What it does

Reads a plugin repo against your house style and tells you what breaks it, most serious first, with the file and a fix for each problem. It ends with a one-line verdict: ready to publish, or how many blocking problems are left. It changes nothing unless you ask.

## When to reach for it

- "review my plugin before i publish it"
- "is this plugin ready to ship"
- "another agent changed the notes plugin, check it"

Not for bringing a whole older plugin into the house style: that's `agentskills-rebuild`.

## It's working if

- Findings come in three groups (won't load, breaks the house style, warnings), each with a file and a fix.
- A clean `check_plugin` isn't the whole answer: it also reads the skills next to your other plugins.
- Your repo is unchanged, and any fixes are offered as one question at the end.
