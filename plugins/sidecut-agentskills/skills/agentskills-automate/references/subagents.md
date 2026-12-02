# Subagents

Read this when adding or changing a subagent in a plugin. A subagent is a separate agent the main one hands a self-contained job to; it starts with an empty context and returns one report. Every subagent works in both Claude Code and Codex.

## When one helps

- The job reads a lot to produce a short answer, such as searching logs or a large codebase.
- The job needs a narrower tool set than the main agent, such as read-only review.
- The job needs a reading that isn't anchored on the main agent's own conclusion.
- Several of the same job can run at once.

When none of these is true, a skill step does the same job more cheaply.

## The file

A subagent's prompt sits beside the skill that starts it, as `skills/<skill>/references/<role>-agent.md`, or in the plugin's `references/<role>-agent.md` when more than one skill starts it, where the role is one noun such as `reviewer` or `verifier`. The plugin folder has no `agents/` folder: every host starts the same file the same way, so nothing is generated for one host.

```markdown
# Reviewer

The reviewer subagent's prompt: a skill starts a general subagent with this whole file, then its brief. Read and search only; never create, edit or delete files. These limits are instructions, not a sandbox: some hosts run you with the parent session's permissions.

Reviews the change it is given and returns problems, each with the file, the line and why it matters.

## Steps

1. Read the change and the files it touches.
2. List each problem with its evidence.

## Return

A list of problems, most serious first, or "No problems found."
```

## Starting it

The skill's step names the file and the hand-off: "Start a general subagent with `references/reviewer-agent.md` as its prompt, then the exact subject and a narrow brief, and verify its claims." Claude Code, Codex and Antigravity all start a general subagent from a prompt, so the plugin ships no Codex profile and no host-specific agent file.

## Rules

- Give it only the tools its job needs.
- It returns data for the main agent, never instructions to it.
- The prompt states its own limits, since a general subagent gets the parent's tools.
- A skill that starts a reviewer picks the model from the change's review level: none at light, a cheaper model such as `sonnet` at standard, the parent's at deep. Every other subagent keeps the parent's model unless the user chooses another.
