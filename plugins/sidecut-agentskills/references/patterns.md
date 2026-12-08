# Patterns behind the house style

Read this when you need the reason behind a house-style rule. The rules themselves are in [house-style.md](house-style.md). Each pattern was seen in published plugins or in our own; the verdict is adopt, adapt or skip, and the reason is what we saw or why we chose it.

## Manifests

| Pattern | Verdict | Why |
| --- | --- | --- |
| Claude manifest finds skills by folder convention, no `skills` list | Adopt | A hand-kept list drifts; one plugin kept the same 12 paths in two files |
| Explicit `commands` and `agents` path lists | Skip | Convention finds them; lists are one more thing to keep in sync |
| Codex manifest in `.codex-plugin/` with an `interface` block | Adopt | Tested: Codex loads plugin hooks only from this layout (openai/codex#47925). It fills in no root variable for MCP servers, but resolves `cwd: "."` from the plugin's folder, so a bundled server runs |
| Agent Plugins 1.0 root `plugin.json` and `mcp.json` with `${PLUGIN_ROOT}`, Codex listing in `extensions.com.openai.interface` | Skip | Tested: with this root manifest Codex starts the bundled server but loads none of the plugin's hooks |
| One manifest per extra host (Cursor, Grok, Kimi, open-plugin) | Skip | Every extra file disagreed with the others: names, descriptions, keyword counts (8, 10, 14, 28) |
| Same description in every manifest | Adopt | In the plugins we read, the copies of a hand-kept description disagreed in every case but one |
| Version in every manifest, nothing checks they match | Adapt | Keep one version in every file and let the checker fail on any mismatch |
| Two byte-identical MCP files (`.mcp.json` and `mcp.json`) | Adapt | Two files are needed for a local server because the hosts use different root variables; the checker keeps them identical apart from that |
| Non-standard fields such as a `note` on an MCP server | Skip | Ignored by hosts and went stale ("read-only in initial release") |
| Marketplace entry with `category` and `tags` | Adopt | Helps the listing; lives in the marketplace file, so in a shared marketplace or a public repo's own install source |

## Skill names and frontmatter

| Pattern | Verdict | Why |
| --- | --- | --- |
| Product prefix on every skill (`notes-find`, `notes-export`) | Adopt | Skills from every plugin share one list of names, so a bare `review-plugin` can clash (anthropics/claude-code#88838); Codex prompts and Claude Desktop show the bare name |
| Mixed name shapes: nouns, verbs, adjectives (`ultimate-scraper`) | Skip | Pick one shape and keep it |
| Prefix plus one plain word everywhere (`notes-plan`, `notes-debug`) | Skip as a fixed rule | Short and easy to say, but stamped on every skill it gave names a reader couldn't place in a menu (`agentskills-server`, `agentskills-usage`). The prefix plus the phrase a user would say keeps the short names that work and adds the object where one word doesn't |
| Only `name` and `description` plus host fields | Adopt | Short frontmatter stays readable and checkable |
| Per-skill `version` and `license` | Skip | Three skills lacked them and one said "MIT License"; the plugin version covers it |
| Routing data in frontmatter (`pathPatterns`, `promptSignals`, `chainTo`, `validate`) | Skip | Up to 507 frontmatter lines in one skill, a third of all lines, partly unused |
| `allowed-tools` scoped to the skill's CLI | Adopt | Fewer permission prompts without opening everything |
| Mixed quoting, literal `\n` in descriptions | Skip | One quoting rule, checked |
| Description: what it does for the user, then "Use when" | Adopt | The common shape across 60+ skills; keep machinery out of the first line |
| "Not for" clause naming the sibling skill | Adopt | Use only where two skills would otherwise overlap |
| "Use when" that leaves out a job the body handles | Skip | In a delivery plugin's agy evals, with only its two branch skills installed, agy opened neither for "clean up merged branches". Adding that phrase got the skill opened and the score from 0.75 to 1.0 |
| "Not for" that excludes the skill's own job | Skip | In the same evals, "Not for cleanup itself" sent agents away from a cleanup request the skill was meant to inform |
| Descriptions from 71 to 1,012 characters | Adapt | Cap the length; the long ones repeated their own bodies |

## SKILL.md body

| Pattern | Verdict | Why |
| --- | --- | --- |
| `Done when` line ending every task skill | Adopt | Gives the agent a clear stopping point |
| Phases that open with a goal and end with a checklist | Adapt | Use when it clarifies the procedure |
| Required section list enforced by a validator | Skip | Validate behaviour and references, not the writing outline |
| "When to use this skill" section | Skip | Repeats the description |
| Copied footer in every skill (feedback, see also) | Skip | Boilerplate that costs context in every skill |
| Stub sections that only say "see references/x.md" | Skip | Use one References table instead |
| Shouting: `IMPORTANT`, `MUST`, `NEVER`, `CRITICAL` | Skip | Plain instructions work as well and read calmer |
| Role line ("You are a ...") | Skip | Says nothing the steps don't |
| Missing H1, H1 reused as a divider mid-file | Skip | One H1 per file, checked |
| Five closing-section names, five cross-reference syntaxes | Skip | Check references; use meaningful headings |
| Mixed fence tags (`sh` and `bash`, `ts` and `typescript`), untagged trees | Skip | One tag per language, `text` for trees |
| Lines over 1,000 characters next to hard-wrapped files | Adapt | Prefer readable paragraphs |
| Mixed dash styles in one plugin (em dashes in one skill, hyphens in another) | Skip | Prefer straightforward punctuation |
| Naming the plain commands a checked command replaces | Adopt | After a delivery plugin's helper proved a branch safe, the agent still deleted it with `git branch -D`. Once the skill named and forbade those commands, it used the helper's checked delete, which also prints how to restore the branch |
| A way in for a smaller job inside a workflow skill | Adopt | A delivery skill opened with fetching remote state, so a request only to clean up branches had no obvious starting point |

## References, examples and scripts

| Pattern | Verdict | Why |
| --- | --- | --- |
| `references/` one level deep, kebab-case files | Adopt | Common shape; the one second level we saw was the part that went inconsistent |
| "Read X when Y" table instead of loading everything | Adopt | Keeps context small |
| Reference file opens with where it's read from | Adopt | Tells an agent landing on the file why it is there |
| Frontmatter on reference files whose names don't match | Skip | References are not skills |
| Fixed template for every entry in a reference set | Adopt | Makes 14 files read alike, where they followed it |
| `upstream/` copy plus overlay for vendored skills | Skip | 122 duplicate files; we rewrite instead of vendoring |
| Small Node scripts with no dependencies inside a skill | Adopt | Runs anywhere the host runs |
| Fetch the live schema instead of trusting memory | Adopt | Avoids stale version facts |
| Hard-coded version facts inside rules | Skip | Went stale against the product's own docs |

## Routers, agents and commands

| Pattern | Verdict | Why |
| --- | --- | --- |
| Router skill with a need-to-skill table | Adopt | The clearest routing form seen |
| "Do not load when" gate on the router | Adopt | Stops the router firing for nearby topics |
| Routing to skills or MCP tools the plugin doesn't ship | Skip | Dangling targets; the checker must fail on them |
| Agent as the only entry point, skills hidden | Skip | Hides skills from people who know what they want |
| Transport detection once (MCP or CLI), then reuse | Adopt | Avoids each skill re-checking setup |
| Slash commands next to skills | Skip | Skills are already invocable; commands duplicate them |
| Agents and commands generated from skill sections with provenance comments | Skip | Machinery a small plugin doesn't need; one template was byte-identical to its output |
| Subagent frontmatter with `tools` and `model: inherit` | Adopt | States what the agent can touch |
| Per-skill `agents/openai.yaml` with display name and starter prompt | Adopt | How Codex shows a skill |

## Hooks, telemetry and feedback

| Pattern | Verdict | Why |
| --- | --- | --- |
| Hooks as plain Node scripts run from `${CLAUDE_PLUGIN_ROOT}` | Adopt | No build step, no dependencies |
| TypeScript hooks compiled to committed `.mjs` | Skip | Drift checked only by function names |
| Timeout on every hook, exit 0 on own failure | Adopt | Session-start hooks without one could spend about 9 seconds |
| Hooks that scan the repo and inject context at session start | Skip | Costs every session, including unrelated projects |
| Skill-use event on `PostToolUse` with matcher `Skill` | Adapt | Keep the event, write a local file only |
| Opt-in marker file, `DO_NOT_TRACK` and CI turn it off | Adapt | Keep the off switches and add `<NS>_SKILL_LOG=0`, but start the log on: it is local-only, so nothing leaves the machine without a yes |
| Default-on network telemetry, install IDs, user-agent tags, `generatedBy` written into user files | Skip | Data leaves the machine without a yes |
| Feedback sending folded into a skill's done criterion | Skip | Mixes the vendor's goals into the user's task |
| Eval-candidate report the user approves before it's sent | Adapt | Feeds the maintainer's own review log instead |

## MCP servers

| Pattern | Verdict | Why |
| --- | --- | --- |
| Remote server as `type: http` and `url`, OAuth handled by the host | Adopt | Nothing secret in the repo |
| Local server bundled to one `index.mjs` | Adopt | Installs with no `npm install` |
| Runtime found through a hard-coded `PATH`, `bun` as the command | Skip | Breaks on any other machine layout; Codex already passes the user's `PATH` and `node` was found in testing |
| Skills that document tools the plugin's server doesn't have | Skip | The checker must match tool names in skills against the server |

## Tests, checks and CI

| Pattern | Verdict | Why |
| --- | --- | --- |
| Validator with issue codes, plain messages and hints | Adopt | Failures say what to fix |
| `--check` mode for anything generated, run in CI before the build | Adopt | The bundled MCP server is the one generated file |
| Per-skill tests that ban known-bad strings | Adopt | Locks in fixes |
| Structural test pinning which hooks are registered | Adopt | Stops a hook appearing or vanishing unnoticed |
| Telemetry forced off in tests by a preload file | Adopt | Tests never write the log or touch the network |
| Validation that needs the network | Skip | Checks must pass offline |
| CI actions pinned by tag, tool versions set to `latest` | Skip | Pin actions by SHA and tools by version |
| Benchmark harness, fuzz files, playground scripts pointing at missing files | Skip | Overkill and partly dead |
| No tests or CI at all | Skip | The plugins without them had the most drift between README, manifests and skills |
| Trigger phrases tried on a second, cheaper host | Adopt | agy skipped skills whose descriptions missed the user's words. Fixture repos in one folder let agents read each other's answers, and uncapped Gemini CLI sessions ran about 1M tokens each |

## Repo docs

| Pattern | Verdict | Why |
| --- | --- | --- |
| README opening with what it is, how it feels and install before any skills table | Adopt | Readers install faster when the opening sells the experience and puts install first, with the skills table below usage |
| README sections written once and never checked | Skip | Every README listed things that didn't exist or left out real skills |
| Keep a Changelog with SemVer | Adapt | Add dates and cover skills, not only manifests |
| `CLAUDE.md` dev guide that opens with one line per command | Adopt | Fast to scan; put it in `AGENTS.md` |
| Dev guide with counts and field lists typed by hand | Skip | Every count in it was wrong; let the checker report counts |
| Privacy section saying what is recorded | Adopt | One we read left out half the fields it recorded; ours lists every field |

## Drift the checker must catch

The plugins we read drifted in the same ways. Each line below is a checker rule.

- A name that differs between manifests (`notes` and `notes-plugin`, `notes` and `Notes`).
- A description, version or keyword list that differs between manifests.
- A skill, tool or file named in a skill, README or manifest that doesn't exist.
- When a README includes a skills table, a skill that exists but isn't in it.
- A heading, fence tag, link style or frontmatter order that breaks the house style.
- A hook without a timeout, or a hook file that isn't registered.
- A bundled file that no longer matches its source.
