# Changelog

## [3.2.1] - 2026-12-15

Free evals reject incomplete or duplicated stand-in pairs and missing graders. The checker resolves relative links between shared guides before suggesting a move.

## [3.2.0] - 2026-12-12

### Added

- `AGENTS_NESTED`, an advisory: an `AGENTS.md`, `CLAUDE.md` or `GEMINI.md` tracked below the repo root. Agent hosts load a file by that name whenever they work in its folder, so an archived or copied one reads as live instructions. Test fixtures, the templates, examples and starters a repo ships, `node_modules` and ignored nested repos are left out; list one under `sidecut.keep` when a folder needs its own instructions.
- `AGENTS_GATE_COPY`, an advisory under the Sidecut profile: an instruction file that restates the merge rule (the squash merge method, a check passing on the latest or exact head, or which check states aren't passes), which the Solo settings and the house-rules pack own. A pointer such as "`.solo/config.toml` is the merge gate" passes.

### Changed

- A plugin repo's Solo block is checked word for word, as other kinds' already were: empty markers or old wording fail `SHAPE_SOLO`, and `sidecut-sync --fix` writes the current block. Missing markers are still `AGENTS_SOLO`'s.
- A new plugin from the generator gets Solo's block between the markers, word for word what Solo's setup writes, instead of empty markers, since it also gets `.solo/config.toml`.

## [3.1.0] - 2026-12-11

### Added

- A Windows workflow, started by hand, runs `npm run check` on GitHub-hosted Windows, free while the repo is public.
- Checks for plugins that break on native Windows. `WINDOWS_MCP_SHELL` fails an MCP server started through `sh`, `bash`, `/bin/sh` or a `.sh` script, which Windows can't start. `WINDOWS_DOLLAR0` fails a shell launcher that cuts `$0` at `/` without turning backslashes into slashes first. Two advisories flag tests that set `HOME` without `USERPROFILE` (`WINDOWS_TEST_HOME`) and code that joins `PATH` with `:` (`WINDOWS_PATH_JOIN`).

### Fixed

- `CI_RUNNER` allows hosted Windows or macOS in a public repo's `workflow_dispatch`-only workflow whose jobs run only `if: ${{ !github.event.repository.private }}`, where they are free. The condition must be that job's own `if:`, exactly; everywhere else it still fails them.
- The template's plugin test sets `USERPROFILE` with `HOME`, so on Windows the usage-log test writes into its own folder instead of the real home.
- On Windows, the host-config guard now stops a subagent reading `~/.codex` or `~/.claude` through a drive-letter, backslash, Git Bash (`/c/Users/…`), Cygwin, `\\?\` or `\\localhost\C$` path, `$USERPROFILE` or `$env:USERPROFILE`, a different letter case, or a name Windows trims (a trailing dot, `::$DATA`), and it now also checks the PowerShell tool. On Windows it also catches `codex.cmd`, `claude.exe` and any letter case, scripts run through `cmd /c`, `/k` or `/r`, or `pwsh`/`powershell` under any spelling of `-Command`, PowerShell's `$home` and `-Path:` spellings, `%USERPROFILE%`, and the C$ share of this machine by its name; it refuses an encoded PowerShell script, in any spelling, and accepts a throwaway home set with `$env:CODEX_HOME = …` in PowerShell, while still checking what that line runs, before the variable is set. It also follows a command inside backticks, pwsh switches written with an en or em dash, a pwsh script that starts at its first word that isn't a switch, and `cmd` with a quoted or valued switch before `/c` or with none; it reads past pwsh switches that take a value, such as `-ExecutionPolicy Bypass`, and a variable set before a pipe, `&`, a quoted `;` or a continued line, or in PowerShell before `&&` or `||`, doesn't reach the command after it. In PowerShell a backtick is text, not a command; in sh, `$(…)` and backticks are checked wherever they appear, quotes included. It used to recognise only paths that start with `/`. On macOS and Linux a backslash stays part of a name, as before.
- `sidecut-sync` runs `npm install` (and `bun install`) on Windows, where npm is a `.cmd` file that only a shell can start; sync used to stop with an error there after changing `package.json`.
- `sidecut-eval` starts Agent Issue on Windows, where npm installs it as `agent-issue.cmd`.
- Findings and sync notes name files with forward slashes on Windows too.

## [3.0.2] - 2026-12-10

### Fixed

- An eval grader that names one of the plugin's own skills now fails `EVAL_CASE` and `sidecut-eval` when no skill folder has that name. A free run's stand-ins call whatever name a grader gives, so a misspelled skill used to pass every free run and fail only with a real agent. Graders that name another plugin's skills, or any skill of a plugin (`plugin:`), are left as they are.

## [3.0.1] - 2026-12-08

### Changed

- Refresh the README with first-use examples, a task-oriented skill guide, theme-aware cover art, and current settings and privacy guidance.

## [3.0.0] - 2026-12-08

### Added

- `ROOT_ONE_SKILL` (advisory): a guide, kit or helper at the plugin root that only one skill reads, and no hook, server, script, test or other skill, is reported with the skill it belongs in. Shared guides, the bundle, the icon and files `sidecut-sync` shares are never reported. None of this plugin's root files qualify: each is read by the server or by several skills.
- A skill folder may have `assets/`: templates, schemas, sample data or an example program the skill uses as they are, one level deep and named from `SKILL.md`. So a kit only one skill uses can move into it, as `ROOT_ONE_SKILL` suggests.

### Changed

- **Breaking:** four skills have new names that say their job: `agentskills-write` is `agentskills-write-skill`, `agentskills-server` is `agentskills-build-server`, `agentskills-automate` is `agentskills-add-automation` and `agentskills-usage` is `agentskills-show-usage`. A request or slash command with an old name no longer loads a skill, so update anything that names one. `agentskills-show-usage` counts the old names in the skill log under the new ones, and names from before 2.25.0 that are current again count as themselves.
- Skill names follow a judgement instead of a fixed shape: the prefix, then the shortest phrase a user would say for the job. One word stays when it says the job in that plugin (`agentskills-review`); the object is added when one word leaves "of what?" or sounds like a sibling. `NAME_SKILL` now checks only what keeps a name typable: the prefix, one to five words in kebab-case, at most 64 characters. A new review row, Skill name fit, holds the menu test. `add_skill`, `agentskills-write-skill` and the patterns file say the same, so the old verb-then-object and one-word instructions no longer contradict each other.
- The house style opens with Fit before rule: each rule is a default with a reason; when the reason doesn't hold, do what serves it and record the difference, and checks hard-fail only what breaks a host, an install, a release or security.
- An MCP server has three placements: stdio, localhost Streamable HTTP and public hosted, picked as the smallest that serves who uses it. `agentskills-build-server`'s guide is now `references/http-servers.md`, covering both HTTP placements, and `agentskills-create` asks which one before scaffolding.

## [2.38.0] - 2026-12-08

### Added

- Hosted is the default for a plugin's MCP server. The house style's MCP servers section says where a server runs (local stdio only when its tools need the user's machine), the Streamable HTTP rules at revision 2026-07-28, where a hosted server's source lives and how it's tested. `agentskills-server` picks the route from that rule and gains `references/hosted-servers.md`, built on Home's `mcp-server` starter; `agentskills-create` settles the route before scaffolding.
- `scaffold_plugin` takes `hostedUrl`: the plugin's `.mcp.json` and `mcp.json` point at that Streamable HTTP endpoint, and the repo gets no `src/server/`, no stdio test and a SECURITY.md that names the URL. A URL that isn't https (or http on localhost) is refused.
- The usage log records the plugin's `version` and `via` (`skill-tool` or `file-read`) on every line.

### Changed

- `scripts/build-server.ts` builds no bundle for a plugin whose only server is hosted, so `npm run check` passes without a dead local server.
- `npm run eval` runs the free Agent Issue stand-ins in every profile. Claude Code's plugin eval, which spends, runs only with `--runner claude` and says so first. `agentskills-write` runs the free evals and asks before any run that spends.
- `agentskills-publish` confirms a release in Codex as well as Claude Code, and says that Codex stays on its first installed version unless the marketplace has `auto_update = true`.

## [2.37.0] - 2026-12-07

### Added

- `sidecut-eval` (`npm run eval`) runs a plugin's `evals/`. With the Sidecut profile it runs them in Agent Issue, free by default: a good and a bad stand-in Claude Code that use no model prove every `tool_used` grader passes and fails, in under a second. `--auth login` (each agent's signed-in plan) or `--auth api-key` (billed) adds agent cells, Claude Code with and without the plugin unless `--agents` names `codex` or `agy`, only after the free run is clean; `--smoke` runs one case per definition first, and a usage limit stops the batch rather than moving onto a key. `regex` and `file_exists` graders run on agent cells, and a case's `case.yaml` scaffold builds its starting folder. Agent Issue missing is an error, never a fallback.
- `EVAL_CASE`: `check_plugin` and `sidecut-check` fail a case `sidecut-eval` can't run (a grader type other than `tool_used`, `regex` or `file_exists`, `tool_used` on a tool other than `Skill`, an `input_match` no skill name matches, a bad `arm`, `min` above `max`, a bad pattern), with no runner installed, so CI catches it.
- The house style's Evals table gains a Runner row, and its Graders and Second host rows are checked.

### Changed

- The template's `scripts/eval.mjs` calls `sidecut-eval` from the pinned checker. Outside the Sidecut profile it still runs Claude Code's own plugin eval, and `--runner claude` keeps that path in the Sidecut profile for this release only.

## [2.36.0] - 2026-12-07

### Added

- `sidecut-check` reports a `biome.json` whose `$schema` version differs from the exact `@biomejs/biome` version pinned in `package.json` as a `BIOME_SCHEMA` advisory with an auto-fix, and `sidecut-sync` updates `biome.json`'s `$schema` automatically whenever `package.json` raises `@biomejs/biome` or already pins a newer version.

## [2.35.1] - 2026-12-06

### Changed

- Organized `src/server/check/` into domain folders (`core/`, `repo/`, `plugin/`, `docs/`), updated the CI workflow templates to `actions/setup-node` `v7.2.0`, and fixed stale doc and settings references.

## [2.35.0] - 2026-12-04

### Added

- The house style asks for no hard-coded model IDs (`claude-…`, `gpt-…`, `gemini-…`, the o-series) in skills, prompts, code or config. Name a tier (fast, standard, deep) or the host's alias, and keep any IDs in one table, a file named for tiers, models or prices. `check_plugin` reports each one it finds as a `MODEL_ID` advisory with its file and line. It reads code and config anywhere, and Markdown in skills, agents, commands, references, prompts and agent rules files, and skips tests, evals, run records (`dogfood/`, `records/`), changelogs, generated or minified bundles and lockfiles.

## [2.34.0] - 2026-12-04

### Added

- With the Sidecut profile, `scaffold_plugin` writes `.solo/config.toml` at Solo's template version 2 with Sidecut Home's Solo baseline: squash merges, review tiers, Conventional Commits, the plans folder, the Linear tracker (team key SC), the repo's own context pack, and the house-rules pack pinned at Home v0.18.3. Its `required_checks` adds `pr-title`, and the scaffold writes `.github/workflows/pr-title.yml` to run it. A repo on Solo's workflow without the Sidecut profile gets the same template version with the tracker as a commented example and no house-rules pack.
- Every scaffolded plugin starts with `docs/domain.md`, and with the Sidecut profile a starter context pack under `docs/context-packs/`. AGENTS.md links both.
- `check_plugin` reports, as advisories, a `.solo/config.toml` whose template version is behind the template's or missing from its opening comments (`SOLO_TEMPLATE`), and a missing context pack or plugin glossary (`STARTER_DOCS`). A missing `VOICE.md` is still reported by `REPO_SYNC`.
- `agentskills-rebuild` copies in the glossary, voice guide, workflow settings and context pack, and is done only when `check_plugin` reports none of them missing or behind.

## [2.33.0] - 2026-12-04

### Added

- `get_settings` returns `new_settings` after an upgrade: the setup questions added since the user's settings file was saved, each with its key, the release it arrived in, its default and the question. Every question records the settings version it arrived in (`SETTING_ARRIVALS`), and the user's file records the version it was saved on (`settingsVersion`). A save raises it to the current version once the save answers every new question, a kept default included, so each is asked once and never again; a save that changes one value leaves pending questions open. A file saved before versions were recorded reads as version 1, and a profile answers every question. Every question so far predates versions, so nothing is asked until a release adds one.
- The skills that call `get_settings` ask about any `new_settings` in one question, recommending each default, and save the answers; the house style's settings section says the same.

## [2.32.2] - 2026-12-04

### Fixed

- Releases no longer wait for `pr-title` on the main commit. That check reads only the pull request's title, so it never runs on main, and a repo that listed it in `required_checks` could never release. The shared publisher (`scripts/release.ts`) and the release script every plugin repo gets from the template both leave pull-request-only checks out of the release gate, and refuse a gate made up of nothing else.

## [2.32.1] - 2026-12-03

### Fixed

- Check that a bundled app id still resolves in its intended account or workspace when rebuilding a plugin or investigating a failed connection.

## [2.32.0] - 2026-12-03

### Added

- `house-style.md` has a Replies section on how a skill talks to the person in a session: the outcome first in one plain sentence, choices and statuses as cards or a short list, questions only for the person's own decisions, gaps kept visible, tool names, files, commands and PR numbers in a folded details part, progress in the task list, and one default for everyone.
- `REPLY_MACHINERY`, a new advisory in `sidecut-check`, flags a skill whose `## Reply` section opens with a file path, a tool name, a command or a PR number instead of the outcome.

### Changed

- The status skill template has a `## Reply` section that opens with whether the plugin is running and its version, with the `get_status` result after it.
- `agentskills-write`'s `writing-skills.md` shows the shape of a skill's Reply, and `agentskills-review` reports Reply sections that open with machinery as warnings.

## [2.31.0] - 2026-12-03

### Changed

- Updated `plugins/sidecut-agentskills/assets/templates/plugin/README.md.tmpl` and `house-style.md` so scaffolded plugins open with a plain one-sentence summary and two short, second-person story paragraphs before `## Install` instead of a bold tagline.

## [2.30.3] - 2026-12-03

### Changed

- Refreshed `README.md` (and `plugins/sidecut-agentskills/README.md`) to lead with a clear, human overview before installation, added `docs/domain.md` glossary and lifecycles, and added the repo-owned `docs/context-packs/agentskills-checker/` context pack.

## [2.30.2] - 2026-12-03

### Changed

- `agentskills-review` explicitly checks network/subprocess timeouts, pinned versions/SHAs, eval coverage and CHANGELOG/manifest sync during review, and offers `agentskills-rebuild` as a follow-up when a plugin has widespread layout or house-style drift.

## [2.30.1] - 2026-12-03

### Changed

- Tighten README and SECURITY wording and use repo-root paths for `plugins/sidecut-agentskills/scripts/server.mjs` so `solo docs-check` resolves cleanly.

## [2.30.0] - 2026-12-02

### Changed

- An ops repo may keep the domain model too: `docs/domain.md`, `docs/domain/<context>.md` and `docs/decisions/NNNN-<slug>.md` are part of its doc set, as they are for app, site and plugin repos, so they're no longer reported as `DOC_STRAY`. An ops repo's runners, lanes and modes need one name each as much as an app's records do, and the glossary belongs beside the code it names. A data repo still has no domain model.

## [2.29.2] - 2026-12-02

### Fixed

- Release waits about three minutes, not 15 seconds, for GitHub to show a draft or an upload it just made. On 2 Dec the drafts for Solo 0.50.0 and Agentskills 2.29.0 and 2.29.1 took longer than that to appear, and each release failed with "The draft is unavailable" until it was rerun.

## [2.29.1] - 2026-12-02

### Fixed

- A plugin repo in the layout from before `plugins/<plugin-id>/`, with `.claude-plugin/plugin.json` or `.codex-plugin/plugin.json` at the root beside `skills/` or `commands/` and no `plugins/` folder, was guessed to be an app, so the check asked for AGENTS.md, PRODUCT.md and the `docs/` set and a review never named the layout. It is now checked as a plugin repo: `REPO_NO_PLUGINS` blocks on the root manifest and says what moves into `plugins/<plugin-id>/`, where the server's source and any commands go, and to run `sidecut-sync --fix` after. A declared kind still wins, and a root manifest beside `plugins/` or with no skills or commands keeps the kind it had.
- The text rules no longer read the files under a top-level `.agents/` that git doesn't track, where agent hosts put copies of plugins and skills, so a copy's length is no longer reported as `BLOAT_LINES` in the repo. Files git tracks there, such as `.agents/plugins/marketplace.json`, are still read, even under an ignore rule, and a folder that isn't a git checkout is read as before.

## [2.29.0] - 2026-12-02

### Changed

- A checkout whose esbuild can't run is not checked, not failed: with no `node_modules`, or outside CI with an esbuild that won't load on this platform (a Linux `node_modules` on a Mac), the server build is a note with the `npm ci` hint instead of a blocking `SERVER_BUILD`. The note says the skills' `allowed-tools` and tool-name checks were skipped with it. In CI, where a clean install that can't load esbuild means a lockfile defect, and for any build error esbuild reports, `SERVER_BUILD` still blocks, as does a missing esbuild in devDependencies. `check_plugin` returns the notes, the checks that couldn't run here, beside the problems.
- Plugin versions are checked from Home's fleet data when the marketplace's pins aren't on disk, as in CI: the repo index names every plugin repo, and a note says the versions were checked against it only. A CI version written out needs only its owner's name, so it is no longer listed as not checked. Ports and runner labels are still read only from their owners' checkouts beside the repo.
- Home's fleet data is read only from `plugins/sidecut-home/assets/fleet/`. Home ships no `server/` folder since its plugin layout move, so the `server/data/` fallback is gone.

### Fixed

- A server that doesn't build says esbuild's error and where it is. An esbuild message that started with a blank line gave `SERVER_BUILD` an empty message.
- `sidecut-sync --fix` said "Up to date" and left a plugin repo's missing AGENTS.md sections for `AGENTS_SECTIONS` to report again. It ran only the fast rules, which skip a plugin repo's AGENTS.md; it now runs the whole check, once when sync has nothing else to change. The installed package carries its templates, and a test keeps it so.
- `LEAK_LINK` exempts the house-rules pin's `source` line only inside a `[[packs]]` table, not anywhere in the Solo settings.
- Sync lists an AGENTS.md line naming `codex/agents` without its trailing slash, and one that says "no" in another clause than the Codex profiles it ships.
- The bundle test finds `require()` calls, through esbuild's shim when minified, beside imports.

## [2.28.1] - 2026-12-02

### Fixed

- `sidecut-check` and `sidecut-sync` started with `ERR_MODULE_NOT_FOUND` in every repo that installs this package, since 2.28.0's CLIs imported `smol-toml`, a dev dependency. The CLI bundles now keep only the package's declared dependencies external and bundle the rest, and a test fails a bundle that imports anything else.
- `LEAK_LINK` no longer fails the house-rules pin `SOLO_PACKS` asks for: a `[[packs]]` `source` line in `.solo/config.toml` or `.solo/config.local.toml` that names Sidecut Home's repo. Any other mention of a private repo there still fails, and a public repo that commits the pin still gets `SOLO_PACKS_PUBLIC`.
- Sync's list of AGENTS.md lines that name the layout before 2.27.0 matches `codex/agents/` only as a path, with its case, so `~/.codex/AGENTS.md` isn't listed, and leaves alone a line saying no Codex profiles ship.

## [2.28.0] - 2026-12-02

### Added

- `SOLO_LEGACY`, an advisory under the Sidecut profile: Solo's settings are still in `solo-workflow.toml`, which Solo 0.49.0 reads for one more release, or an old `solo-workflow.toml` sits beside `.solo/config.toml`. `solo config --migrate` moves them; when a workflow pins the shared `publish-plugin.yml` before v2.28.0, the fix says to move that pin first.
- `SOLO_RELEASE_PIN`, blocking under the Sidecut profile: a repo whose settings are in `.solo/config.toml` while a workflow pins `SidecutStudio/sidecut-agentskills/.github/workflows/publish-plugin.yml` at a tag before v2.28.0, or at a commit whose `# vX.Y.Z` comment names one, whose release script reads only `solo-workflow.toml`, so the release would fail. A commit with no version comment gets a note asking for one; a branch such as `main` reads the newest script and passes; a commented-out `uses:` line doesn't count. Prerelease tags compare by their numbered parts (`rc.2` before `rc.10`), and a personal `preferences.toml` that isn't TOML is named at its own path.
- `SOLO_PACKS`, an advisory under the Sidecut profile: the Solo settings don't pin Sidecut Home's `house-rules` pack under `[[packs]]`, or pin a Home tag older than `v0.9.0` (a prerelease counts as older than its release), or pin a commit, which can't be compared. A pin is what Solo would load: a git `source` naming Sidecut Home's own repo with a `ref`, and a `path` of `plugins/sidecut-home/assets/packs` (with `pack = "house-rules"` or none) or ending in `/house-rules`; or a folder `source` in a Home checkout, which is read as it is. A public repo pins it in its gitignored `.solo/config.local.toml` or `~/.config/solo/preferences.toml`, which count when they're there, so its CI is expected to show the advisory. A settings file that isn't TOML is reported as unreadable.
- `SOLO_PACKS_PUBLIC`, an advisory: a public Sidecut repo pins the pack in its committed settings, which publishes the private source.
- The house style's Context packs section: a pack's rule files start with `title`, `applies_when` and optional `tags` frontmatter (checked in review, not by the checker), and the workflow reads them through its own command. Under the profile's workflow the checker leaves `docs/context-packs/` out of the stray check, and a rule its pack's README links is no orphan.

### Changed

- **Breaking:** `PLUGIN_LAYOUT` is exact: TypeScript, a spec, a test fixture or anything but flat Markdown in `references/` inside a plugin fails the check.
- Solo's settings are `.solo/config.toml` under the Sidecut profile. `SOLO_REQUIRED`, the merge-gate owned fact (which now names the file the repo keeps), the generated files and the release scripts read it first and `solo-workflow.toml` after it, so a repo on either passes. `required_checks` is read as TOML, the top-level key only. The repo root accepts `.solo/`. The AGENTS.md Solo block names the file the repo keeps: "Follow `.solo/config.toml`" once it has moved, the old wording until then. The gitignore block adds `.solo/*.local.toml` beside the old local file.
- A new Sidecut-profile plugin gets `.solo/config.toml` in the shape of Solo's commented template, with its answers in place, instead of `solo-workflow.toml`.
- `sidecut-sync` removes the one-line pointers an earlier Agentskills release left at old `server/data/<guide>.md` paths once their new homes exist, only when the file is exactly the line sync wrote, and with `git rm`, which leaves a tracked file with local changes in place. A pointer a plugin wrote itself, or one someone added to, is listed for its author. `sidecut-sync --check` fails while a removal is pending. `LAYOUT_LEGACY` stays an advisory for a `server/` folder that still holds files.
- Agentskills' plugin no longer carries the old `server/` pointers. Its own settings stay in `solo-workflow.toml` this release, since Sidecut Ops' ruleset sync reads only that file; they move once Ops reads `.solo/`.

## [2.27.0] - 2026-12-02

### Added

- The plugin layout: a shipped plugin holds only `skills/`, `references/` (guides more than one skill reads, and subagent prompts more than one skill starts), `assets/` (files the server or skills use as they are, one folder per kit), `scripts/` (the bundled server and helpers), `hooks/`, its manifests, README, LICENSE and CHANGELOG. The MCP server's source moves to `src/server/` at the repo root and its bundle to `plugins/<plugin-id>/scripts/server.mjs`; the template, `.mcp.json`, `mcp.json`, `mcp_config.json` and `scripts/build-server.ts` follow.
- `PLUGIN_LAYOUT`, an advisory in this release and exact from 2.28.0: TypeScript, a spec, a test fixture, or anything but flat Markdown in `references/` inside a plugin. `LAYOUT_LEGACY`, an advisory for one release: a plugin's `server/`, `agents/` or `codex/` folder from the layout before.
- `sidecut-sync` moves a plugin to the layout with `git mv`: the shared guides and report kit, the plugin's own Markdown guides the server doesn't read, and the server's source, bundle and licences when its code doesn't read files left in `server/data/`. It rewrites the old paths in the plugin and the `plugins/<plugin-id>/` forms of them across the repo, leaves a one-line pointer at each moved guide's old path for one release, and lists every file it doesn't know for the author. When anything might find `server/data/` by a name it works out (the server's source or a file it imports from outside its folder naming the data folder at all, the bundle building a path into it, source that reaches outside its folder, or a hook or script naming the old folder without one literal file name), every `server/data/` file and the server stay where they are and are listed. A plugin beside other work, a repo that keeps its own `src/`, or source that finds other files from `import.meta`, keeps its server where it is. AGENTS.md lines outside the blocks sync owns that name the old layout are listed for the author.
- `SKILL_OVERLAP`, an advisory: two skills whose descriptions or pages share most of their words. `agentskills-review` also compares every pair of skills by job.

### Changed

- Agentskills itself follows the layout: the house style, patterns and shared guides are in `references/`, the templates, profiles, report kit and eval examples in `assets/`, and the reviewer subagent's prompt is `references/reviewer-agent.md`, which review and rebuild start as a general subagent. A subagent's prompt sits beside the skill that starts it; the house style drops the `agents/` folder and Codex profiles.
- The scaffold's eval examples come from the plugin north stars: an export skill's request and a near miss over the same three notes replace the summarize and count-words pair.
- Until a plugin moves, the checker and the build script read the old `server/` layout, and shared guides still in `server/data/` stay in sync there. The Sidecut profile finds Home's fleet data in `plugins/sidecut-home/assets/fleet/`, then `server/data/`.
- The `pre-tool-use-host-home.mjs` hook holds a call to the host-config rule when it comes from a subagent, not only ones named `sidecut-agentskills:` or `agentskills_`, since the reviewer now runs as a general subagent: Claude Code marks a subagent's call with an `agent_id`, and Codex's own roles keep their names. A main session started with `--agent`, and Claude Code's own `statusline-setup` and `claude-code-guide` agents, pass.
- `PLUGIN_ASSET` accepts any folder under `assets/`, one per kit; only a loose file other than `icon.png` at the top of `assets/` is flagged.
- `SKILL_INVOKE_WORDS` counts the `references/` guides a skill names, as it counted `server/data/` ones.
- `SKILL_REPEATED_TEXT` leaves a line alone when it names a plugin-level guide in `references/` (or the plugin root, or `server/data/`, as before); a line naming a skill's own `references/` file still counts.
- The checker notes a repo where two plugins would build their servers from the same `src/server/`: a repo builds one server there.

### Removed

- The Claude Code subagent `sidecut-agentskills:reviewer` (`agents/reviewer.md`) and its Codex profile, `codex/agents/agentskills-reviewer.toml`. The reviewer's tool limits were enforced by the host; as a general subagent its limits are instructions in its prompt, and the hook above keeps it out of the user's host config.
- The eval examples `count-notes-words`, `summarize-notes` and `revise-one-price`.

## [2.26.0] - 2026-12-01

### Added

- One skeleton for every task skill: Steps, the skill's own sections, `## Red flags` (one line each, each from a real incident and the release that fixed it), `## Rationalizations` (a two-column table), the Resolve section, then `## Done when` as a `- [ ]` checklist. `SKILL_SHAPE`, an advisory, flags a skill that lacks one of them while the plugin's other skills carry it, a Done when that isn't a checklist, or a Rationalizations section that isn't a two-column table.
- Skill pages: a repo may keep `docs/skills/<skill>.md` with exactly `## What it does`, `## When to reach for it` and `## It's working if`. `SKILL_DOCS` (exact) fails a missing page, a page for no skill, or other headings.
- The domain model's files, `docs/domain.md`, `docs/domain/<context>.md` and `docs/decisions/NNNN-<slug>.md`, are part of the app, site and plugin doc sets, so `DOC_STRAY` leaves them alone. The app AGENTS.md template points at them for a new or renamed concept, route, table or top-level folder.
- `tests/routing.test.ts` in the template and in Agentskills itself: three requests per skill and a negative owned by a neighbouring skill in `tests/fixtures/routing.json`, ranked by TF-IDF over each skill's name and description. It fails below 95% at rank 1, when a negative reaches the skill it must not, or when swapping two skills' descriptions, with their names left in place, leaves it passing. A request that shares no word with a skill doesn't reach it.
- The template's status skill and its new `docs/skills/<key>-status.md` page follow the skeleton, with no Red flags until the plugin has a history; skill pages count as linked, so a new one isn't an orphan. The router template's Done when is a checklist. `add_skill` starts a new skill's page and its three routing requests when the repo keeps them, and `agentskills-write` says to fill them in.

### Changed

- `SKILL_TITLE` accepts the name word as an all-caps acronym (`# QA`), and `agents/openai.yaml` may use the same.
- The template's `scripts/build-server.ts` minifies the bundled server. The stale-bundle check builds the way the repo's own build script does, so a repo that hasn't synced it yet still passes. Agentskills' own bundle drops from about 1.0 MB to 0.55 MB.
- Agentskills' own skills carry the skeleton and a page each, and four descriptions say the request words their routing test missed.

## [2.25.1] - 2026-12-01

### Added

- `LINK_OUTSIDE`, exact, under the Sidecut profile: a link in Markdown, a template or YAML outside the profile's owner fails unless it points at the hosts' docs and specs, MCP, JSON Schema, or the docs and releases of a tool the template configures. A repo allows another domain under `sidecut.links` in `package.json`, with its reason.

### Changed

- The patterns behind the house style are a table of pattern, verdict and our reason, with no source column. `agentskills-write` folds its outside-pattern guide into `writing-skills.md`: a pattern seen elsewhere becomes the skill's own rule and example, and the skill names and links no outside source. The house style's naming, size and writing-skill rules say the same with their own examples.

### Removed

- Links to other projects' skills from `agentskills-write` and `agentskills-automate`, with each idea they pointed at kept in the skill's own words. The trigger cases are synced from sidecut-evals, where one names no outside product now.

## [2.25.0] - 2026-12-01

### Added

- `SKILL_INVOKE_WORDS`, an advisory for a skill whose SKILL.md plus the `server/data/` guides it names pass 4,000 words, the most one run of the skill can read. Past it, detail the skill needs only sometimes belongs in a reference it reads when that case comes up.
- `agentskills-usage` counts a renamed skill's older log lines under its current name, from this release's renames and each other plugin's CHANGELOG.

### Changed

- **Breaking:** Agentskills' own skills follow its naming rule from 2.23.0, the prefix and one plain word. A request to an old name no longer loads a skill.

| Was | Now |
| --- | --- |
| `agentskills-create-plugin` | `agentskills-create` |
| `agentskills-write-skill` | `agentskills-write` |
| `agentskills-build-mcp-server` | `agentskills-server` |
| `agentskills-design-workflow` | `agentskills-automate` |
| `agentskills-review-plugin` | `agentskills-review` |
| `agentskills-rebuild-plugin` | `agentskills-rebuild` |
| `agentskills-publish-plugin` | `agentskills-publish` |
| `agentskills-show-usage` | `agentskills-usage` |

- A new plugin's status skill is `<key>-status`, not `<key>-check-status`. `sidecut-sync` still updates the starter evals of a plugin made earlier, under the `<key>-check-status` name it keeps.
- The Sidecut profile's AGENTS.md fix names the new setup skill, now that its workflow plugin renamed it.
- Evals synced from sidecut-evals f3aad91, with the trigger cases under the new names.

## [2.24.0] - 2026-12-01

### Changed

- `server/data/user-input.md` is cut from 741 to about 420 words with the same rules, and tests now assert each one. The phrases hosts depend on stay: `AskUserQuestion`, `request_user_input`, `ask_question`, "completed chat turn first" and "cannot satisfy a separate plan approval".
- `server/data/visual-reports.md` now holds only the format choice and the material table, so a skill that names it loads about 390 words instead of about 1,000. Building, the shared design and voice, and checking a report move to a new `server/data/visual-report-build.md`, read only when the choice is an HTML report. Agentskills' own skills point at it where they build one.
- `sidecut-sync` copies `visual-report-build.md` into every plugin that has `visual-reports.md`, and `REPO_SYNC` reports it when it's missing or differs. In a measured Solo prototype these two cuts took the mean words a skill run loads from 3,071 to 2,332.

## [2.23.0] - 2026-12-01

### Changed

- Skill names are the plugin prefix and then one plain word a user would say: `notes-find`, `agentskills-review`. Up to 3 words are still allowed when one would be unclear, so every existing name keeps passing `NAME_SKILL`. The rule used to require a verb and an object of 2 or 3 words, which made names like `agentskills-write-skill`. Of seven popular skill sets we read, none used verb-object names; one kept a short prefix with one plain word, and the rest used distinctive phrases.

## [2.22.0] - 2026-12-01

### Added

- `PORT_TAKEN` blocks code or config, outside history and tests, that listens on or defaults to a port the ownership map reserves for another repo, such as `port: 8750` or `DEV_PORT = 8750`. Framework and database defaults such as 3000, 5173 and 5432 are left out. Offloadr's `bun run dev` had taken Agent Issue's viewer port, and the prose-only `OWNED_PORT` advisory never saw it.

## [2.21.1] - 2026-11-30

### Fixed

- `agentskills-write-skill`'s second-host trigger test names Agent Issue's renamed skills, `sidecut-agent-issue:agent-issue-write-definition` and `sidecut-agent-issue:agent-issue-start-run`, now that Eval Bench is Agent Issue.

## [2.21.0] - 2026-11-30

### Added

- The house style and `agentskills-write-skill` now say that every job a skill handles appears in its description's "Use when" in the words a user would type, that "Not for" never excludes a job the skill handles, that a skill wrapping an action in a checked command names and forbids the plain commands it replaces, and that a workflow skill points a request for only a smaller job straight at its section. In agy test runs, a skill whose description left out "clean up merged branches" was never opened, and an agent that used a checked command to find a safe branch then deleted it with `git branch -D`.
- `agentskills-write-skill` tries each job phrase on a second, cheaper agent with Agent Issue: a plain prompt and a near miss, one fixture repo per definition, free oracle variants that prove the graders before a paid run, and turn and token caps.
- `sidecut-sync --fix` adds a missing Read this when or Decisions section to AGENTS.md from the template, in order, and `AGENTS_SECTIONS` names which sections are missing or unexpected.

### Fixed

- `BLOAT_SMALL_REF` no longer flags a short reference or example that a test, script, server file or another skill reads by its path.
- `SERVER_BUILD` tells a checkout that lists esbuild but has no `node_modules` to run `npm ci`, instead of telling it to add esbuild to devDependencies.

## [2.20.0] - 2026-11-29

### Added

- `sidecut-check` and `check_plugin` check a repo against its kind's doc set: a missing file fails with `DOC_MISSING`, and `sidecut-sync --fix` starts it from the kind's skeleton in `templates/kinds/`; any other Markdown at the root or under `docs/` warns with `DOC_STRAY`.

### Changed

- AGENTS.md in every kind but data keeps `Read this when`, `Commands`, `Layout`, `Rules` and `Decisions`, CLAUDE.md is the one line `@AGENTS.md`, and a data repo keeps only its README.

## [2.19.0] - 2026-11-28

### Added

- `sidecut-check` and `check_plugin` warn with `README_OPENING` when a plugin README opens with a table or list of guarantees before saying what the plugin is, and with `SKILL_DESCRIPTION_MACHINERY` when a skill description's first line leads with machinery words or counts.
- `agentskills-write-skill` ships copy templates, worked examples and source links in `references/writing-skills.md` and asks for the user's own reference pages and saved verdicts before writing a skill that teaches writing.

### Changed

- Repos can now reorder their READMEs: `## What it does` is optional and goes below install and usage when present, and `check_plugin` passes READMEs ordered around install, commands and usage while still requiring `## Install` first.
- The scaffolded README template opens with the display name, a bold one-line summary, a user-side paragraph, install, features and the skills table below.
- The house style rule for skill descriptions asks for what the skill does in the user's own words first, then when to use it, keeping machinery words out of the first line.
- `agentskills-review-plugin` flags READMEs opening with a table or guarantees list and skill descriptions leading with machinery as warnings rather than blocks.

## [2.18.1] - 2026-11-28

### Fixed

- Recognize data repos with an npm validation toolkit in clean checkouts.
- Check data repos for machine-specific paths and hostnames, including saved JSON runs up to 10 MB, and check public data repos for private links.

## [2.18.0] - 2026-11-27

### Added

- `sidecut-check` blocks hard-coded home-directory paths (`LEAK_PATH`) in shipped or public files, local machine and runner hostnames (`LEAK_HOSTNAME`) excluding `.orb.local` and examples, and links to private repositories or private sites in shipped or public files (`LEAK_LINK`).

### Changed

- Heuristic copy, owner-mention, staleness, pointer, bloat and skill-description phrasing checks (`COPY_WEAK`, `COPY_OWNER`, `STALE_DATED`, `DEAD_POINTER`, `AGENTS_BUDGET`, `SKILL_DESCRIPTION_SHAPE`) report as advisories and warnings and never fail `sidecut-check`.
- Repo-kind detection on a clean checkout reads `web/package.json` alongside root `package.json` and detects sites kept under `web/` or marked by `sitemap.xml`.
- Both the text scanner and `TEST_GIT_ENV` skip nested git repositories ignored by `.gitignore`.
- `sidecut-sync` supports Bun repositories (`bun.lock` with no `package-lock.json`), protecting `bun.lock`, keeping `packageManager`, and running `bun install` when `package.json` changes.

## [2.17.0] - 2026-11-27

### Added

- `get_settings` and `save_settings` MCP tools. `get_house_style` puts your own house style guide first when your settings name one.

### Changed

- A stranger's first use now sets Agentskills up for them. Before any skill names or creates anything, it asks, together and once: your GitHub owner, author name and URL, plugin id prefix (none is fine), marketplace, licence, CI mode, and the house style and voice to follow (Agentskills' own, adapted, or your own guide). It saves the answers to `~/.config/agentskills/settings.json`, says in one line where they live and how to change them, and every later skill reads them and says which it's applying. The setup questions no longer offer the `sidecut` profile; Sidecut Studio's values apply only when you name that profile.
- New repos made with your own settings carry no Sidecut names. Agentskills' marked blocks, `package.json` key and usage log go under `agentskills` (`agentskills:start`, `agentskills.keep`, `AGENTSKILLS_SKILL_LOG`, `~/.agentskills/skill-log.jsonl`). The `sidecut-check`, `sidecut-icon` and `sidecut-sync` commands keep their names. The checker reads both namespaces, and a repo keeps the one it already uses, so repos made before this keep passing unchanged. Your house style and voice guides stay in your own settings file, never in a repo. Repos with the `sidecut` profile come out byte for byte as before.
- Skills mean your house style when they say "the house style", starting from Agentskills' own, and mention Sidecut only for the Sidecut profile. `agentskills-show-usage` reads both usage logs.

## [2.16.0] - 2026-11-27

### Added

- `sidecut-check` checks a whole repo of any kind: `plugin`, `app`, `marketplace`, `ops`, `site` or `data`, declared as `sidecut.kind` in `package.json`, read from the profile's repo index or guessed from the files. Each kind other than a plugin repo keeps the AGENTS.md sections of its template in `templates/kinds/`; an app's starts with a "Read this when" map. AGENTS.md carries the current Solo block and CLAUDE.md imports AGENTS.md.
- Rules over every repo's text: internal links, retired names (CHANGELOG and tests may keep them), dated "as of" notes, pointer-only files, identical copies that nothing keeps the same, an AGENTS.md past 200 lines or 32 KiB, the owner described in public copy, and facts `owners.toml` gives to another repo (runner labels, plugin and CI action versions, the merge gate) written out in docs.
- Advisories for another repo's reserved port written out, Markdown nothing links to, docs over 500 lines, reference files under 30 lines that one skill reads, and stock phrases and hedges. In GitHub Actions the checker prints problems as errors and advisories as warnings on changed lines only, with one notice per kind.
- `sidecut-check --fast` runs the quick text and shape rules for a pre-push guard (`templates/kinds/lefthook.yml.tmpl`), and `--links` checks external links, for a scheduled job.
- `sidecut-sync --fix` writes the current Solo block, adds CLAUDE.md's `@AGENTS.md` import and replaces the retired studio name, in a repo of any kind.

### Changed

- A repo that ships a plugin beside other work, or holds several plugins, gets the plugin checks and its kind's checks, instead of the plugin checks only. With no `sidecut.kind` and no repo index the kind is guessed, usually app or marketplace, so such a repo now needs its kind's AGENTS.md sections and CLAUDE.md import: declare `sidecut.kind`, or list a deliberate difference under `sidecut.keep`.
- `sidecut-sync` keeps `server/data/visual-reports.md` and `visual-report.css` identical in every plugin that carries them. The guide's agent-tooling table moved into the house style's Visual reports section, and the guide now covers Gemini/Antigravity.

## [2.15.0] - 2026-11-27

### Added

- `publish-plugin.yml` takes an optional `plugin` input, so a repo whose `package.json` names an app can release its plugin. The plugin's manifests then carry the version. Callers that leave it out behave as before.

## [2.14.0] - 2026-11-27

### Added

- Plugin scaffolds now write a status trigger and an adjacent-plugin near miss from the portable eval fixtures. Skill scaffolds seed a trigger from the skill description, and a `<prefix>-summarize-notes` skill gets both notes cases with their shared workspace file. `agentskills-write-skill` points to the bundled cases and shows how to adapt them.

### Changed

- On the next `sidecut-sync` after updating to this release, a dedicated plugin repo gets the new status prompts and routing graders in place of any untouched older starter cases. Edited cases and suites tracked by `evals-source.json` keep their current contents.
- `sidecut-check` now requires a router's own trigger case when its name also prefixes a specialist's case.

## [2.13.0] - 2026-11-27

### Added

- Antigravity can run more than the usage log hook. A script runs there once the plugin's root `hooks.json` names it, and `sidecut-sync` then writes its entries from its `PreToolUse`, `PostToolUse`, `Stop` and `SessionStart` ones in `hooks/hooks.json`, with Antigravity's tool names in the matcher, and drops it when the Claude Code hooks stop registering it. Solo had kept a hand-written `hooks.json` for its merge guard and turn guard; sync now writes the same file.

### Changed

- The user-input guide tells Gemini/Antigravity to show new options, drafts or results in a finished chat turn before calling `ask_question`, since the question prompt there covers what the same turn just wrote. Solo had carried this as a local difference.
- The hooks guide covers Antigravity's hooks and adds three lessons from Solo's guards: keep a hook's work linear in its input, decide from words or recorded state instead of parsing shell commands, and act in a prompt hook only on what the user typed.
- The `reviewer` agent can read current docs with WebFetch and WebSearch, and cites them or marks a finding unverified when it turns on how a host, library or service behaves.

## [2.12.1] - 2026-11-27

### Fixed

- `agentskills-build-mcp-server` said `.app.json` takes the `plugin_asdk_app_…` id from the ChatGPT plugins page. It takes the same id without the `plugin_` prefix (`asdk_app_…`), the form Codex's own code and installed plugins use.

## [2.12.0] - 2026-11-26

### Changed

- The Sidecut CI template scans for secrets with the studio's shared `scan-secrets` action, which installs the pinned TruffleHog without Bun and fails on any verified or unknown secret the commit reaches, in place of the curl, checksum and tar lines each repo carried. The hosted template keeps its pinned download, since a repo outside the studio can't use an action from a private repo.

## [2.11.1] - 2026-11-26

### Fixed

- The CI templates pinned `actions/setup-node` at v6 while repos that don't sync from them had moved to v7.1.0, so every plugin repo synced from Agentskills fell back to v6. They now pin v7.1.0. Dependabot can't see the templates, so a test fails when a template pins an action at a different commit than this repo's own workflows, and this repo now has a Dependabot config that moves those.

## [2.11.0] - 2026-11-26

### Added

- `agentskills-build-mcp-server` had a route for turning a new hosted server into a registered app: the owner registers it on the ChatGPT plugins page and copies its `plugin_asdk_app` id into `.app.json`, with the direct MCP route kept under the same name as its fallback. In Claude, the server stays a direct MCP entry in Claude Code and can be added as a custom connector or submitted to the directory. The steps link each host's current docs. Before, the only app route assumed a connector that was already registered, so a new server shipped to Codex as a plain server entry. A trigger case, from sidecut-evals, covers the request.
- A hook refused this plugin's subagents, such as the reviewer, any `codex` or `claude` command without a throwaway `CODEX_HOME` or `CLAUDE_CONFIG_DIR` in the same command, and any read of `~/.codex`, `~/.claude` or `~/.claude.json`, telling them what to run instead. Claude Code and Codex both send the subagent's name to the hook, so the main session is untouched. A reviewer had run `codex mcp list` against the owner's own config, which printed a live token. The reviewer's instructions in both hosts say the same.

### Changed

- `agentskills-publish-plugin` stopped before releasing a plugin whose hosted server signs in until sign-in had been done through Claude Code and Codex themselves, ending in a harmless read. A scripted OAuth client doesn't count. A host left unproven needs the user's agreement and is named in the CHANGELOG entry. Codex's `codex-testing.md` gained the sign-in step in an isolated profile.

## [2.10.1] - 2026-11-26

### Fixed

- `sidecut-sync` put the `git-env` block after a test preload's imports when the file has no line it can anchor to. It used to go at the very top, above the imports, which Biome's import ordering rejects.

## [2.10.0] - 2026-11-26

### Added

- `sidecut-check` reported `TEST_GIT_ENV` when test code runs git and nothing drops the `GIT_*` variables a git hook exports, so a test run from a pre-push hook can't write into the real checkout (one set `core.bare=true` there). Dropping them in the test preload (Vitest, Jest or Bun), in the test itself or in a helper it imports all count, as does giving git an env of its own; reading them doesn't. git run through a variable or an alias, or from the code under test, isn't seen. The template's `tests/setup.ts` carries a `git-env` block that does it, and `sidecut-sync` adds the block to a repo's existing `tests/setup.ts`.
- `sidecut-check` reported `SOLO_REQUIRED` for any `required_checks` entry that no workflow job reports, such as `secrets` left behind after the two-job CI template, since the merge gate would wait for it forever. A job's `name:`, matrix entries, called workflows and names built from expressions count. A check another service reports goes under `sidecut.keep`.
- `sidecut-evals-stamp` checked a repo's copied evals against `evals-source.json` without the rest of `sidecut-check`, for repos not built from the template. The tree hash now lives in one place: `sidecut-check` and `sidecut-evals-stamp` use it, and sidecut-evals imports the same code from `bin/evals-hash.mjs`. A symlink loop in a copied folder is a finding instead of a hang.

### Changed

- `sidecut-sync` synced a repo that ships its plugin beside other work, such as an operations repo with its CI plugin, instead of printing "Nothing to sync": the usage log hook, the Antigravity files, the packaged guide, `scripts/eval.mjs` once the repo has `evals/`, the marked blocks it already carries and the checker pin. It leaves that repo's other files and its own tool versions alone, and `sidecut-check` reports the same drift there as `REPO_SYNC`.
- The template's `scripts/eval.mjs` found its plugin as the one folder in `plugins/` with a Claude Code manifest, so it runs where the package is named after other work.
- A repo without esbuild got a `SERVER_BUILD` problem that says the checker builds the server with the repo's own esbuild and that Bun's bundler can't stand in, instead of "Cannot find module 'esbuild'". The house style says a Bun-only repo adds esbuild too.

## [2.9.0] - 2026-11-26

### Changed

- The Sidecut CI template ran a pull request in two jobs instead of three: the TruffleHog secret scan moved to the last steps of `check`, which now clones full history, and the `secrets` job is gone, so a PR takes one fewer runner slot. The runner picker job skipped itself in `air` mode instead of taking a light runner to answer, and pinned the picker's newest release, which counts only private-repo hosted minutes. A new Sidecut-CI repo's Solo settings and release script required only `check`; hosted CI keeps its `secrets` job. An existing Sidecut-CI repo that takes the new `check.yml` drops `"secrets"` from `required_checks` first.

## [2.8.1] - 2026-11-26

### Fixed

- Two quick merges each publish their own version. The release script used to quit when main had moved past its commit, so the earlier version was never tagged (sidecut-home 0.3.0 and 0.4.0). It now publishes any checked commit still on main, and marks it Latest only when no newer version is tagged. The template's Release workflow keeps every waiting run (`queue: max`), so a third quick merge no longer cancels the second one's release. This applies to the template's `scripts/release.ts`, so repos pick it up with `sidecut-sync`, and to this repo's own release script.
- `scaffold_plugin` says which Agentskills version its templates came from (`templatesVersion`). A session's server can be older than the release a repo pins, and copying its files into that repo brought back old versions of `scripts/eval.mjs` and the usage-log hook. The rebuild skill now checks the version before copying.

## [2.8.0] - 2026-11-26

### Added

- `sidecut-check` reported `EVAL_SOURCE` when a repo's `evals-source.json` lists a copied evals folder whose files no longer match its recorded hash, so evals generated from another repo can't be edited in place unnoticed. A repo without the file is unchanged, and the file is part of the repo layout.

## [2.7.0] - 2026-11-26

### Added

- `agentskills-rebuild-plugin` shipped `scripts/record-parity.mjs`, which records a plugin's tools, read-only tool output on fixed inputs, skills, hard-rule lines and hooks as JSON in one run, for the before and after comparison.
- `sidecut-check` reported `SKILL_ALLOWED_MCP_MISSING` when a skill names a read-only tool of its plugin's server that `allowed-tools` doesn't list. A repo moving to 2.7.0 lists each read-only tool its skills name, usually `get_status` in its status skill; `sidecut-sync` doesn't add it. The template's status skill lists `get_status`, and `agentskills-publish-plugin` lists `get_house_style`, which it reads.

### Changed

- `agentskills-rebuild-plugin`'s parity record included the trigger evals before and after, and treated a case that already failed before the rebuild as a known failure to rerun, not a regression.
- The template's `scripts/eval.mjs` passed `--trust-plugin`, so `npm run eval` ran in a background or CI shell instead of stopping at the trust prompt. `sidecut-sync` carries it to each repo.
- The house style let a plugin for a product with its own results view name that view as the visual for its comparisons.

### Fixed

- The usage log hook counted an Antigravity `read_file` or `view_file` read of a skill on macOS, where `/var` resolves to `/private/var` and the path the host sent never matched the plugin's resolved folder.

## [2.6.3] - 2026-11-25

### Fixed

- The Sidecut profile routes delivery through Solo and describes the review and setup jobs without naming specialist skills. A regression check catches direct skill references in the profile.

## [2.6.2] - 2026-11-24

### Changed

- `VOICE.md` exempts skill descriptions, labels and manifest text from the Oxford comma. These are routing text with a length budget, and no Sidecut plugin's descriptions used it. Run `npm exec --no -- sidecut-sync` after updating the pin.

## [2.6.1] - 2026-11-24

### Fixed

- The usage log hook counted skill runs in the Antigravity CLI, which reads a `SKILL.md` with `read_file` and a `Path` argument; 2.6.0 matched only the app's `view_file` and `AbsolutePath`. Antigravity's `hooks.json` now runs it after `read_file` too. Run `npm exec --no -- sidecut-sync` after updating the pin.

## [2.6.0] - 2026-11-24

### Added

- Every plugin installs in Antigravity. Scaffolding writes `.antigravity-plugin/plugin.json`, `mcp_config.json` (with an MCP server) and a root `hooks.json` (with the usage log hook), all from the Claude Code and Codex files, and `sidecut-sync` writes them into plugins made before. The checker reports them as `ANTIGRAVITY_MISSING`, `ANTIGRAVITY_SYNC` or `ANTIGRAVITY_UNEXPECTED`.
- The usage log hook counts Antigravity's skill reads, with `host: "antigravity"`: the first `view_file` read of a `SKILL.md` inside the installed plugin, or a shell read through `run_command`. A failed read, a later chunk and a read of another copy of the plugin aren't counted.
- New READMEs show how to install the plugin folder in Antigravity from a clone.

### Changed

- `sidecut-sync` restores the usage log hook from the template, so a plugin picks up hook changes without a manual copy. A hook kept under `HOOK_SKILL_LOG`, or by its path, is left alone; a keep under `REPO_SYNC` alone no longer covers it.
- `sidecut-version` sets the version in the Antigravity manifest too, when the plugin has one.
- The house style covers Antigravity's manifest, MCP config and hooks, and the skills that build MCP servers, hooks and subagents say what Antigravity gets from sync and what it doesn't.

## [2.5.0] - 2026-11-24

### Changed

- `agentskills-review-plugin` and `agentskills-rebuild-plugin` choose the report format in a numbered step: 5 or more problems, or a parity table, go out as an HTML report with the verdict in chat.
- `server/data/visual-reports.md` replaces "when it makes the answer clearer" with a concrete test, and drops the lines that steered reviews back into chat.
- `server/data/user-input.md` adds Offer follow-ups: a finished review offers its next actions as one question through the host's question tool, instead of a prose "want me to" line; `agentskills-review-plugin` uses it.
- The house style's Visual reports section adds review rows for where the format is chosen and how follow-ups are offered.

## [2.4.3] - 2026-11-24

### Changed

- Refreshed `README.md`, `AGENTS.md`, and `server/data/house-style.md` to match current repository layout (`bin/`, `evals/`, `scripts/`), CLI commands (`sidecut-icon`, `sidecut-version`), `SCAN_TEXT` rules, and Gemini/Antigravity guidance.

## [2.4.2] - 2026-11-24

### Changed

- `agentskills-build-mcp-server` and `agentskills-design-workflow` document Antigravity/Gemini (`mcp_config.json`, `variables`, and `agents/<role>.md` with `subagent: true` and native tool names) alongside Claude Code and Codex.

## [2.4.1] - 2026-11-24

### Changed

- `agentskills-build-mcp-server` documents `mcp-remote` as a stdio bridge option in `references/remote-servers.md` for hosts without native remote OAuth, when OAuth origin/redirect checks fail, or for legacy SSE endpoints, along with `--header` and `--transport` flags.

## [2.4.0] - 2026-11-24

### Added

- `check_plugin` warns about a step or paragraph over 120 words (`SKILL_LONG_STEP`) and a line of 12 or more words that two of a plugin's skills both carry (`SKILL_REPEATED_TEXT`), such as one failure list pasted into every skill. A pointer to the plugin root or a shared file may repeat.

### Changed

- The house style says SKILL.md is the skill's source, written by hand: an MCP prompt or command that needs the same instructions reads the file, and a repo rule that regenerates skills is drift to remove.
- `agentskills-rebuild-plugin` replaces a skill generator with hand-written skills, and matches the user's other plugins in the same marketplace. `agentskills-review-plugin` checks for a generator and reads the plugin next to two of its siblings. `agentskills-write-skill` says shared text once.

## [2.3.0] - 2026-11-23

### Changed

- The guide skills follow before asking a question is `server/data/user-input.md`, and the house style, templates and skills say "user" where they meant the person being asked. `sidecut-sync` removes a repo's old `owner-input.md` and points its skills at the new file.

## [2.2.0] - 2026-11-23

### Added

- `get_house_style` takes a `profile` and adds that profile's extra rules, from the user's saved profile when none is given.
- A portability test fails when a shipped file names a private repo, Sidecut Studio's own workflow or products, or a personal path outside the `sidecut` profile.

### Changed

- Agentskills works for anyone with no private setup: with no profile, `scaffold_plugin` writes no workflow settings file or markers, and the checker no longer asks for them.
- Everything Sidecut Studio uses only for itself, its workflow, private CI repo and shared marketplace, lives in the optional `sidecut` profile.
- `agentskills-publish-plugin` publishes to the plugin's own repo or any shared marketplace, following that marketplace's own instructions.
- The release script reads its required checks from a workflow settings file only when the repo keeps one, and otherwise requires `check` and `secrets`.
- `sidecut-icon` draws the full stop in the repo's brand color.
- `get_house_style` returns a profile's rules as a section of their own, such as `Sidecut profile`.
- The README, skills, examples and visual report frame describe plugins in general terms.

## [2.1.3] - 2026-11-23

### Changed

- Skill authoring guidance shows how to adapt upstream patterns, scope context, and make a skill's optional guidance and file changes discoverable.
- Workflow design guidance covers setup inspection, scoped repair, context packs and evidence-backed docs scaffolding and refresh.

## [2.1.2] - 2026-11-22

### Fixed

- On Windows, `sidecut-check` and `check_plugin` no longer report every skill support file as `SKILL_FILE_UNEXPECTED`, and every reported file uses `/` separators, as on Linux and macOS. `scaffold_plugin` and `add_skill` list the files they wrote with `/` too.

## [2.1.1] - 2026-11-22

### Changed

- The hooks guide in `agentskills-design-workflow` shows how a `PreToolUse` hook blocks a call on both hosts, says that matching hooks run at the same time and any deny wins, says to treat hook input as untrusted, and says to start a new session after changing a hook.

## [2.1.0] - 2026-11-21

### Added

- `SCAN_TEXT`, an advisory that names each shipped text file mentioning credentials, CI secrets, your own CI runners, an unpinned package launcher or a download-and-run install. Claude's plugin scan reads those files, not the MCP server, and a plugin whose files stopped naming such things lost its Caution label. It never fails a check. A plugin whose job is that text lists its files under `scanTextAllow` in `.agentskills.json`.

### Changed

- The CI templates' runner labels, secret and token names, and pinned tool downloads now come from the server's code, so Agentskills' own shipped files have nothing for `SCAN_TEXT`. Generated CI files are unchanged.

## [2.0.0] - 2026-11-21

### Added

- Settings for who publishes a plugin: GitHub owner, author, homepage, plugin-id prefix, marketplace, CI mode, licence and brand color. Scaffolding reads a call's answers over `~/.config/agentskills/settings.json` (or under an absolute `$XDG_CONFIG_HOME`); each new repo records what it was made with in `.agentskills.json`, which check and sync read, falling back to what the manifests say. Values that would need escaping in JSON or YAML are refused, and `save: true` saves the settings only after the repo is written.
- The `sidecut` profile, which holds Sidecut Studio's values as one setting.
- A new plugin lists itself as a marketplace by default, with both marketplace files and the README steps that add this repo.
- Hosted CI by default: `check`, `secrets` and `gate` on GitHub-hosted `ubuntu-24.04`, and a release job on the same.

### Changed

- `scaffold_plugin` asks once: with no saved settings it writes nothing and returns the questions, then saves the answers when called again with `save: true`. `npm run new` takes the same answers as flags.
- The templates and `check_plugin` read the owner, author, homepage, prefix, marketplace, CI mode and brand color from settings instead of assuming Sidecut Studio.
- `agentskills-create-plugin` asks the settings questions once, and `agentskills-publish-plugin` publishes to the repo's marketplace instead of always to one shared marketplace.
- Upgrading: existing Sidecut repos keep working unchanged, since a repo with no `.agentskills.json` whose manifest points at a SidecutStudio repo is checked and synced with the `sidecut` profile. To pin it, add `.agentskills.json` with `{ "profile": "sidecut" }`.

## [1.4.1] - 2026-11-20

### Changed

- `check_plugin` and `sidecut-check` start the checked repo's server with only `PATH`, `HOME`, temp and locale variables, so it never sees a token from the environment they run in. The tool description and server instructions say it builds that server with the repo's own `esbuild` and starts it.
- The usage log hook in `hooks.json` runs as `"command": "node"` with the script in `args`, so it starts on Windows without Git Bash. The template and `HOOK_COMMAND` follow; `codex-hooks.json` keeps the one-line form.
- The README's Privacy section lists what the plugin runs on your machine and what each part reads and writes.

### Removed

- The rules hook that rebuilt `~/.codex/AGENTS.md` from `~/.claude/rules` at the start of each session. It moved out of Agentskills, so Agentskills runs no hook at session start.

## [1.4.0] - 2026-11-19

### Added

- `README_INSTALL_BLOCK` in `check_plugin` and `sidecut-check` flags a plugin README whose Install section has no code block.

### Changed

- The README pattern shows rather than tells: install commands sit in a code block with short `#` comments, and a plugin built around a file people write ends Use with one commented example of it. The template's README follows it.
- The public install check ignores a trailing `#` comment on each step.

## [1.3.0] - 2026-11-19

### Added

- `CI_TOOLS` in `check_plugin` and `sidecut-check` flags a job that uses `setup-ci-tools` without installing Bun first.

### Changed

- The template's pull request jobs ask for the lighter runner label the runner picker now routes them to, and the secrets job no longer installs Node.js.

### Fixed

- The template's Check and Release workflows install trufflehog and gh from their pinned downloads with a checksum check. The `setup-ci-tools` action runs on Bun, which plugin repos no longer install, so repos made from 1.2.x failed their secrets job and would fail their first release.

## [1.2.2] - 2026-11-18

- New skills from the template point to the owner-input guide in a plain sentence instead of a leftover comment.

## [1.2.1] - 2026-11-18

- Ask for material owner choices through the active host's question tool, with a chat fallback. Reuse settled requirements and keep unanswered permission requests pending.
- Include the shared owner-input guide in plugin scaffolds and skill templates.

## [1.2.0] - 2026-11-18

### Added

- Generate both host versions and the npm lock version with sidecut-version.
- Share the checked GitHub release workflow across Sidecut plugin repositories.

## [1.1.0] - 2026-11-18

### Changed

- Keep behavioural eval cases in the development repository, outside installed plugins. Stage a temporary plugin for native Claude Code evals.
- Simplified the workflow section of `AGENTS.md`.

## [1.0.0] - 2026-11-18

### Changed

- Use Node.js, npm, esbuild and Vitest for plugin development, checks and distribution.
- Separate editorial guidance from functional standards; remove mandatory prose structures.

## [0.12.0] - 2026-11-17

### Changed

- The usage log hook is on by default. It still records only `time`, `plugin`, `skill` and `host` to `~/.sidecut/skill-log.jsonl` and sends nothing. `SIDECUT_SKILL_LOG=0` (or `false`, `off`, `no`), `DO_NOT_TRACK=1` or a CI environment turns it off. Plugins copy the new `post-tool-use-skill-log.mjs` from the template to pass `HOOK_SKILL_LOG`.
- The house style's usage log switch, the template README, SECURITY and plugin tests, `agentskills-show-usage` and the telemetry pattern verdict say the same.

## [0.11.0] - 2026-11-16

### Added

- Added this repo's own install source, `.claude-plugin/marketplace.json` and `.agents/plugins/marketplace.json`, so anyone can install Sidecut Agentskills from GitHub without a private marketplace.
- Added the Install source section to the house style: a public repo carries both marketplace files and its README gives install steps that work without any private marketplace.
- Added `README_INSTALL` to `check_plugin` and `sidecut-check`, which flags a public repo's README whose install steps name a marketplace the repo doesn't provide.
- Added `public-install.md` to `agentskills-publish-plugin`, which proves a public repo's install steps from clean Claude Code and Codex profiles.

### Changed

- Changed the README's Install section to the public steps for Claude Code and Codex.
- Changed `REPO_MARKETPLACE` to require both marketplace files in a public repo, listing only its plugin, and to allow none in a private one.
- Changed `agentskills-create-plugin`, `agentskills-rebuild-plugin`, `agentskills-review-plugin` and `agentskills-publish-plugin` to set up, check and prove a public repo's install source.

## [0.10.0] - 2026-11-16

### Added

- `agentskills-show-usage` reads the shared skill log and shows which Sidecut plugin skills ran in Claude Code and Codex, whether recording is confirmed in each host, and what the log can't see, such as plugins without the hook.
- The house style's usage log rules say how the log is read: one reader for every plugin that keeps it, and a plugin with richer usage of its own may add a `<prefix>-show-usage` skill that checks recording works.
- The house style's visual report rules ask for two or three rendered directions with the real words, after researching real examples, before a new page or identity is built.

### Changed

- Visual reports open where the user already is: an Artifact or the built-in browser in Claude Code, the in-app browser in Codex. They are no longer handed over as files to download.

## [0.9.2] - 2026-11-16

### Fixed

- The `agentskills-unsure` router eval counted any Agentskills skill as the router, because `input_match` is a regular expression and every skill name starts with the router's. It now anchors on the closing quote, and `agentskills-write-skill`'s eval reference says how to do the same for any router.

## [0.9.1] - 2026-11-16

### Added

- `REPO_CHECKER_VERSION`: the checker reports when the sidecut-agentskills in `node_modules` isn't the version `package.json` pins, so a stale install can't pass a check that CI fails. `agentskills-publish-plugin` says what to do about it.
- `agentskills-write-skill` says how to scaffold the router with `add_skill`.

### Fixed

- `scaffold_plugin` pinned `sidecut-check` to the new plugin's own version (`#v0.1.0`) instead of this release, so a fresh repo failed `bun run check` and had no `sidecut-icon`. It now pins the Agentskills version that generated it.
- `add_skill` refused the router's name, though the checker requires a router once a plugin has 4 or more skills. It now writes a router skeleton for the prefix alone.
- The heading-case check rejected a router's display-name title, which `SKILL_TITLE` requires. `SKILL_TITLE` already pins every skill's H1, so the case check skips it.
- The house style named the router's H1 `# Start`; it is the plugin's display name, as the checker and the title rule say.
- The layout check flagged a `.codex/` folder holding only the ignored subagent profiles skills copy into `.codex/agents/`. It now treats that folder as host state, like `.claude/`, and the template `.gitignore` ignores `.codex/agents/`.

## [0.9.0] - 2026-11-15

### Added

- Added visual-report guidance, a Sidecut HTML/CSS layout and licensed offline Geist fonts for useful comparisons, diagrams and reports.
- Added the Visual reports house-style section, available through `get_house_style`.

### Changed

- Plugin reviews, rebuilds, workflow designs and tool comparisons used visual reports where helpful. Skill authoring covered visual-output procedures and packaged assets when applicable.

## [0.8.5] - 2026-11-14

### Changed

- `agentskills-publish-plugin` names the repo in every `gh` command and counts a release only when its repo, version and commit all match the merge.
- `agentskills-rebuild-plugin` settles the whole rename with the user before building: plugin id, skill prefix, repo name, config and state file names, and how existing installs move over.

## [0.8.4] - 2026-11-14

### Changed

- `agentskills-publish-plugin` ships a plugin built in another repo by bundling the released tag or `main` commit into its shared marketplace, since claude.ai can't install straight from a private plugin repo. It no longer edits `git-subdir` pins in both marketplace files.

## [0.8.3] - 2026-11-14

### Fixed

- The repo layout check no longer fails a checkout where Claude Code keeps its worktrees in `.claude/worktrees/` next to ignored local settings. Anything else in `.claude/`, a tracked or unregistered worktree, or a symlinked `.claude/` still fails.

## [0.8.2] - 2026-11-14

### Fixed

- Renamed plugins can retain their original repository URL through an explicit `REPO_PLUGIN_ID` exception. Full repository checks and template sync stay active instead of treating the repository as an app that merely contains a plugin.

## [0.8.1] - 2026-11-14

### Changed

- Guidance and checker messages use the workflow's shorter skill names.

## [0.8.0] - 2026-11-14

### Added

- The MCP skill covers bundling an existing registered app connector, with verified identity, managed and direct connection routes, and separate installation, authentication and view checks.
- The checker accepts `.app.json` and its Codex manifest reference, validates declarations and catches mismatched names or a managed app hiding a local server.

### Changed

- Hosted connections take their own path through the skill without local-server build steps. View checks use the intended host instead of assuming all Codex editions render text only.
- Generated project guidance includes the managed connector and remote fallback rule.

## [0.7.2] - 2026-11-14

### Changed

- `agentskills-publish-plugin` also publishes a plugin that lives inside another product's repo, such as an app. That kind is pinned in its marketplace to one commit of `main` by its `sha`, not to a release tag. The skill says how to tell the two apart from the marketplace entry.

## [0.7.1] - 2026-11-14

### Fixed

- An app repo that ships a plugin next to its own code gets the plugin checks only, even when its `package.json` is named after the plugin. The whole repo is checked only when the manifest's `repository` is named after the plugin, or after the plugin without `sidecut-` and the package is named after the plugin.
- `sidecut.keep` works when only the plugins are checked, and a key that no longer covers anything fails there too.

## [0.7.0] - 2026-11-13

### Added

- A session-start hook keeps your personal rules the same in both hosts. It rebuilds `~/.codex/AGENTS.md` from `~/.claude/rules/*.md`, so you only edit the rules folder. It does nothing until you run it once with `--init`.

## [0.6.1] - 2026-11-13

### Changed

- A plugin repo may have a `docs/` folder for longer documentation, such as a specification.

## [0.6.0] - 2026-11-13

### Added

- `sidecut-sync` keeps a plugin repo up to date with sidecut-agentskills. It moves the repo to the latest release, then rewrites the files the house style owns (`CLAUDE.md`, `scripts/build-server.ts`, `scripts/release.ts`), the blocks marked `sidecut:start house-style` in `.gitignore`, `AGENTS.md` and `SECURITY.md`, and raises the shared tool versions in `package.json`. Everything outside the blocks stays the repo's. `--check` lists the changes without making them.
- A repo lists deliberate differences under `sidecut.keep` in `package.json`, each with its reason. The checker shows them as kept and fails a key with no reason or one that no longer covers anything.
- The checker's first line says whether it checked the whole repo or only its plugins, and why. `check_plugin` returns the same, plus the kept differences.

### Changed

- `REPO_SYNC` replaces `REPO_CLAUDE_MD`, `REPO_GITIGNORE`, `REPO_RELEASE_SCRIPT` and the build-script copy check.
- `check` and `build` may add the repo's own steps, as long as the standard ones run in order.
- The template's `.gitignore` also ignores personal workflow overrides and `.claude/settings.local.json`.

## [0.5.1] - 2026-11-13

### Fixed

- The checker runs the repo checks on a plugin repo that kept an older name, when its `package.json` is named after the plugin. Before, such a repo skipped them all.

## [0.5.0] - 2026-11-13

### Added

- Every plugin repo releases itself. The template adds `release.yml` and `scripts/release.ts`, the same in every repo. After Check passes on `main`, they publish the manifest version if it has no release yet: the `v<version>` tag, a GitHub Release with the CHANGELOG entry, the plugin folder as a ZIP and its checksum. They never replace a published release.
- The checker reports a repo with no release workflow (`CI_RELEASE`) or a changed release script (`REPO_RELEASE_SCRIPT`).

### Changed

- `agentskills-publish-plugin`: merging the version bump is the release. It confirms the published release instead of tagging by hand.
- `agentskills-review-plugin` and the subagent guidance size reviews to the change, using review levels. Light gets no reviewer, standard gets the reviewer on a cheaper model, and deep gets it on the parent model. A rebuild is always deep.
- This repo now publishes its own releases this way.

## [0.4.0] - 2026-11-13

### Changed

- `agentskills-rebuild-plugin` records each skill's hard rules (every never, always, only when, don't and must) and each hook's decisions on fixed inputs, and counts a weaker rule or a changed decision as a regression even when the tests pass.
- `agentskills-rebuild-plugin` finds every place outside the repo that uses a name the rebuild changes, asks before renaming anything already in use, and updates the marketplaces and other repos after the release.
- `agentskills-rebuild-plugin` pushes a draft PR early and after each step, and keeps parity records and rebuild notes out of the repo's files.
- Skills name a subagent as `<plugin id>:<role>` in Claude Code, and the checker accepts that form instead of reporting a missing skill.
- Skills and the checker point at the workflow's renamed skills.

## [0.3.0] - 2026-11-13

### Added

- `sidecut-icon` (`bun run icon` here) draws a plugin's icon: a near-black rounded tile, one white Lucide mark and an orange full stop. A new plugin starts with a plain box mark, and `agentskills-create-plugin` asks which mark it should have.

### Changed

- Every plugin's `brandColor` is `#FF6B00`, and the checker enforces it. `scaffold_plugin` and `bun run new` no longer take a brand color.
- Each skill's `agents/openai.yaml` sets `icon_small` and `icon_large` to `../../assets/icon.png`, so Codex shows the plugin's icon beside its skills.
- Sidecut Agentskills has its own icon, a blocks mark.

## [0.2.1] - 2026-11-13

### Changed

- `agentskills` asks what a request's result is for before handing over, and sends a view drawn in the chat to `agentskills-build-mcp-server`.
- `agentskills-build-mcp-server` checks the tool in Codex as well as Claude Code, works with any repo's build and test commands, and has new references on testing in Codex and on views drawn in the chat.
- The tool-design reference says why tools take the project's path, to keep required inputs few, and to keep the field names of JSON a tool wraps.

### Fixed

- `check_plugin` no longer crashes on a folder inside a skill's `references/`, `examples/` or `scripts/`. It reports the folder as `SKILL_FILE_UNEXPECTED`.

## [0.2.0] - 2026-11-13

### Added

- The `reviewer` subagent, which `agentskills-review-plugin` and `agentskills-rebuild-plugin` hand work to. `bun run build` writes its Codex profile to `codex/agents/`, and the skills copy it into the project before the first use in Codex.
- Skill metadata for both hosts: `argument-hint`, `model` and `effort` in the frontmatter, pre-approved MCP tools in `allowed-tools`, and `brand_color` and the invocation policy in `agents/openai.yaml`. The checker enforces each.
- `hooks/codex-hooks.json`, so every hook also runs in Codex. The usage log counts a skill in Codex when Codex reads its `SKILL.md`.

### Changed

- Every skill name starts with the plugin's short name: `agentskills-write-skill`. The router is `agentskills`, replacing `start`.
- Codex reads `.codex-plugin/plugin.json` and a `mcp.json` that runs the server with `cwd: "."`. The root Agent Plugins 1.0 `plugin.json` is gone, because with it Codex loads none of the plugin's hooks.
- The hooks and subagents guidance covers Codex, which has both.

### Fixed

- The usage log records `codex` as the host in Codex; it used to say `claude-code` in both.
- `bun run build` follows a licence file that is a symlink.

## [0.1.2] - 2026-11-13

### Added

- Every plugin repo builds with `scripts/build-server.ts`, which also writes `server/THIRD_PARTY_LICENSES.txt` with the licence of each package the bundle inlines. It reads every file whose name starts with licence, license or copying, in any case, and falls back to the package's `license` field. The checker requires both.
- `bun run check` ends with `bun scripts/build-server.ts --check`, so a stale bundle or licence notice fails it.

### Fixed

- Display names keep acronyms in capitals, so `acme-ci` is `Acme CI`. The house style lists them.
- The template server finds its manifest from its source as well as its bundle.
- The checker's public-repo CI rule no longer skips a job that has no `runs-on`, reads jobs at any indentation, and its runner hint fits public repos.
- `bun run new` rejects a long description that isn't 2 or 3 sentences, as the checker does.
- A package bundled from a nested `node_modules` or Bun's isolated store is credited to itself, not the package above it.
- `publish-plugin`'s marketplace reference uses the HTTPS URL, which Claude Code can clone without SSH keys.

## [0.1.1] - 2026-11-13

### Changed

- The checker accepts a public repo's CI when every job runs on `ubuntu-24.04`, and the house style says so.

## [0.1.0] - 2026-11-12

### Added

- `build-mcp-server` skill.
- `create-plugin` skill.
- `design-workflow` skill.
- `publish-plugin` skill.
- `rebuild-plugin` skill.
- `review-plugin` skill.
- `start` skill.
- `write-skill` skill.
- `get_house_style`, `get_patterns`, `check_plugin`, `scaffold_plugin` and `add_skill` tools.
- Plugin and repo templates, and the `sidecut-check` command that other plugin repos run as `bun run style`.
- Local usage log, off unless `SIDECUT_SKILL_LOG=1` is set.
