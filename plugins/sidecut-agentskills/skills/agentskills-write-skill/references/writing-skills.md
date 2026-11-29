# Writing skills and plugin copy

Read this when writing a skill that teaches writing (copy, docs, READMEs or messages) or drafting a plugin's README and feature copy. Rules alone produce flat or jargon-heavy text; fill-in shapes and real examples produce a voice.

## Ask the user first

Before writing a skill that teaches writing, ask for two inputs from the user:

- **Their own reference pages:** public sites, repos or files whose writing they want to match.
- **Their saved verdicts:** approved and rejected lines, or a voice file in the repo such as `VOICE.md`, plus the `voice` guide from `get_settings`.

Never invent defaults or substitute another owner's pages when the user has not supplied theirs.

## Packaging borrowed patterns

- Ship templates and real examples inside `references/` so the agent reads the shape before drafting.
- Link each borrowed pattern back to its live source page.
- Keep any quote to one short line, and write down only the repo's own decisions.
- Never write point-in-time summaries of another project or dated notes.

## Shapes for plugin writing

### README opening

1. `# <Display name>`
2. One bold line naming what the plugin is (`**A ... for ...**`).
3. One short paragraph on what using it feels like from the reader's side, adapted from [Superpowers](https://github.com/obra/superpowers) (`"starts from the moment you fire up your coding agent"`).
4. `## Install` with the commands in a code block, placed in the first screen as [Hermes Agent](https://github.com/NousResearch/hermes-agent) does.
5. Features or commands, then an optional `## What it does` skills table below usage.

For a command-line tool or plain reference repo, put one sentence on what it is and what you do with it, one plain promise with its proof, `## Install`, commands, flags, config, worked examples, where data lives, and tests.

### Feature blurb

Use a 2 to 4 word plain heading, then one or two sentences shaped as `[Reader verb] [object], and [result]`, adapted from [Orca](https://orca.dev) (`"Hand a big task to one agent."`). Split a third sentence into a second feature.

```markdown
### Release check

Point at a branch and see every broken check before you tag. Runs locally with no network calls.
```

### Why this exists (Problem and fix)

Name two or three complaints the way the user would phrase them, adapted from [Matt Pocock's skills](https://github.com/mattpocock/skills). Under each, write **The problem** in one or two sentences, **The fix** naming the skill or command, and a `BEFORE` / `AFTER` line when it sharpens the point.

### Example prompts

Put two or three real requests in a code block right after the feature they demonstrate, lowercase and specific, adapted from [pstack](https://github.com/backnotprop/pstack):

```text
check my notes plugin before i publish it
```

Finish a landing section or closing call to action with one plain line and the install command, in the spirit of [Plannotator](https://plannotator.ai) (`"Your next plan deserves more than a rubber stamp."`).

## Words to keep out of the first screen

Keep these machinery words and stock fillers out of README openings and skill description first lines until the reader already knows what the tool does for them:

`worktree`, `MCP`, `manifest`, `CI`, `trace`, `harness`, `orchestration`, `pipeline`, `lifecycle`, `workflow`, `seamless`, `production-grade`, `powerful`, `robust`, and counts of tests, pull requests, skills or tools.
