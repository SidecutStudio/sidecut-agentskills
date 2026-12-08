# Write skill

## What it does

Writes or rewrites one skill so it opens on the right requests and stays quiet on the wrong ones. Each skill comes with trigger evals that prove both.

## When to reach for it

- "add a skill that drafts the weekly status email"
- "my summarize skill keeps firing when i ask for a translation"
- "this skill file is way too long, cut it down"
- "write evals for the release skill"

Not for the tools a plugin's server offers: that's `agentskills-build-server`.

## It's working if

- Every job the skill does is in its description's "Use when", and each near miss names the skill that owns it.
- A rewrite keeps every rule the old skill stated.
- `npm run style` is clean and every trigger and near-miss eval passes.
