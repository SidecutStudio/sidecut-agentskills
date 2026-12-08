# Rebuild

## What it does

Brings an older plugin into your house style on a branch without losing anything it does. You get a before-and-after comparison of its tools, skills, hard rules, hooks and checks, with every difference explained.

## When to reach for it

- "bring my old notes plugin up to the template"
- "clean the drift out of this plugin"
- "move this plugin onto the agentskills layout"

Not for one change to a plugin that already passes its checks: that's `agentskills-write-skill`.

## It's working if

- Trigger evals run before and after, so an old failure isn't read as a new one.
- No hard rule comes out weaker, even when the tests pass.
- Every other repo and marketplace that used an old name is updated, or you chose to leave it.
