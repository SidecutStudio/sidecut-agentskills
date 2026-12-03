# Writing skills and plugin copy

Read this when writing a skill that teaches writing (copy, docs, READMEs or messages), drafting a plugin's README and feature copy, writing a skill's `## Reply`, or turning a pattern you saw elsewhere into a skill's own guidance. Rules alone produce flat or jargon-heavy text; fill-in shapes and real examples produce a voice.

## Ask the user first

Before writing a skill that teaches writing, ask for two inputs from the user:

- **Their own reference pages:** public sites, repos or files whose writing they want to match.
- **Their saved verdicts:** approved and rejected lines, or a voice file in the repo such as `VOICE.md`, plus the `voice` guide from `get_settings`.

Never invent defaults or substitute another owner's pages when the user has not supplied theirs.

## Turning a pattern into the skill's own guidance

A pattern seen in another project becomes this plugin's own rule, with its own example and reason. Read the original and the official documentation it relies on, then work out the trigger, the least context the agent needs and how it checks the result.

- Ship templates and real examples inside `references/` so the agent reads the shape before drafting. Write the examples for this plugin's own subject.
- Name and link no outside skill set, plugin or site the pattern came from, and quote none of it. Link only host docs and specs the skill needs to operate, and the docs of a framework or tool the skill works with; under the Sidecut profile, list a framework's docs domain under `sidecut.links` in `package.json` with its reason. A skill can name the framework it supports (Expo Router, shadcn/ui); it doesn't link another project's skill for it.
- Write down only the plugin's own decisions. Never write point-in-time summaries of another project or dated notes.
- Keep the trigger and common steps in `SKILL.md`, and open a topic reference when the task reaches its decision or verification point. A routing skill, for example, keeps route discovery and the basic checks in its body and loads deep-link guidance only when a change touches it. Read the project's SDK version and actual route tree before recommending version-specific APIs.
- Make optional files, dependencies and their effects visible before writing: say which files the skill will add and what they depend on, preview the edits, and check the resulting diff. For a plugin, the existing manifests and the References table are where those files are declared.
- For a skill that gathers context, start from the task's entry point, its direct consumers, the contracts it touches and the checks that cover it, and gather more only when evidence calls for it. For a resumed task, start from the accepted constraints, the current diff, the next action and the latest checks that apply. Link the files and the short evidence so another session can pick it up.

## Shapes for plugin writing

### README opening

1. `# <Display name>`
2. One bold line naming what the plugin is (`**A ... for ...**`).
3. One short paragraph on what using it feels like from the reader's side, told from the moment they start (`"It starts when you open a notes folder and ask for this week's summary."`).
4. `## Install` with the commands in a code block, placed in the first screen.
5. Features or commands, then an optional `## What it does` skills table below usage.

For a command-line tool or plain reference repo, put one sentence on what it is and what you do with it, one plain promise with its proof, `## Install`, commands, flags, config, worked examples, where data lives, and tests.

### Feature blurb

Use a 2 to 4 word plain heading, then one or two sentences shaped as `[Reader verb] [object], and [result]` (`"Export a week of notes, and get one PDF to send."`). Split a third sentence into a second feature.

```markdown
### Release check

Point at a branch and see every broken check before you tag. Runs locally with no network calls.
```

### Why this exists (Problem and fix)

Name two or three complaints the way the user would phrase them (`"My notes are spread over five folders."`). Under each, write **The problem** in one or two sentences, **The fix** naming the skill or command, and a `BEFORE` / `AFTER` line when it sharpens the point.

### Example prompts

Put two or three real requests in a code block right after the feature they demonstrate, lowercase and specific:

```text
check my notes plugin before i publish it
```

Finish a landing section or closing call to action with one plain line with a little personality and the install command (`"Your notes deserve better than a folder called misc."`).

### A skill's Reply

When a skill's answer has a set shape, give it a `## Reply` section and write its first line as the person will read it: the outcome in one plain sentence (`"Your notes plugin passes, with two warnings to look at."`). Statuses and choices come next, as cards or a short list, then a folded details part with the tool names, files, commands and PR numbers. The Replies section of `references/house-style.md`, from the loaded plugin root, has the whole rule.

## Words to keep out of the first screen

Keep these machinery words and stock fillers out of README openings and skill description first lines until the reader already knows what the tool does for them:

`worktree`, `MCP`, `manifest`, `CI`, `trace`, `harness`, `orchestration`, `pipeline`, `lifecycle`, `workflow`, `seamless`, `production-grade`, `powerful`, `robust`, and counts of tests, pull requests, skills or tools.
