# Plugin standards

Read this when writing or changing anything in a plugin, skill, MCP server or plugin repo made with Agentskills. Rules marked yes in the Checked column fail `npm run check`; the rest are for review. The reasons behind the rules are in [patterns.md](patterns.md).

## Fit before rule

Each rule here is a default with a reason, not a shape to stamp on every repo. Before applying one, check that its reason holds for this repo, host, user or skill.

- **When the reason holds,** follow the rule as written.
- **When it doesn't,** do what serves the reason. Record the difference where the next reader finds it: under `<ns>.keep` in `package.json` with why, or in the pull request.
- **A new rule** carries its reason, so it ports to another owner's plugins and can be judged where it doesn't fit.
- **Checks hard-fail** only what breaks a host, an install, a release or security. Taste is an advisory or a review row, so a check never stands in for judgement.

## Settings

Who publishes a plugin comes from the user's settings, not from these rules: the GitHub owner (`org`), the author's name and URL, the homepage, a plugin-id `prefix`, the `marketplace` that lists the plugin, the CI mode (`hosted`, or `sidecut` for that profile's own runners), the licence, the brand color, and the user's own `houseStyle` and `voice` guides, as a path or URL. These rules are Agentskills' house style: the starting point. Where the user's own guide differs, it wins. Where a rule below says `<org>`, `<author>`, `<homepage>` or `<prefix>`, it means the value from settings.

| Where | Holds | Read by |
| --- | --- | --- |
| A tool call or `npm run new` flags | Answers for that one call | scaffolding, over the user's file |
| `~/.config/agentskills/settings.json` (or under an absolute `$XDG_CONFIG_HOME`) | The user's answers, saved once | scaffolding, over the defaults |
| `.agentskills.json` at the repo root | The answers a repo was scaffolded with | check and sync, over what the manifests say |

Scaffolding reads the call's answers, then the user's file, then the defaults; a new repo has no answers file yet. Check and sync read only the repo: its answers file, or, without one, what its manifests say. The defaults are hosted CI, no prefix, MIT, and the plugin's own repo as its marketplace. Owner, author, URLs and brand color are refused if they'd need escaping in JSON or YAML. One optional profile, `sidecut`, holds Sidecut Studio's own values and adds the rules in `profiles/sidecut.md`, which `get_house_style` appends when that profile is in use and returns as the section `Sidecut profile`. Nothing in it applies to a repo made with your own settings. A repo with no answers file is checked with the owner and author its manifest names. With no settings saved, `get_settings` and `scaffold_plugin` return the questions to ask and write nothing. A skill asks them all together, once, before it names or writes anything, never answers them itself, and saves the answers with `save_settings`. The `sidecut` profile is used only when the user names it; nothing falls back to it. The settings file records the settings version it was saved on. When a release adds a question, `get_settings` returns it under `new_settings` (its key, the release it arrived in, its default and the question) until the next save; a skill asks about them all in one question, recommending each default, and saves the answers, a kept default included, so none is asked twice.

Agentskills' own markers, `package.json` key and usage log sit under one namespace: `agentskills` (`agentskills:start` blocks, `agentskills.keep`, `AGENTSKILLS_SKILL_LOG`, `~/.agentskills/`), or `sidecut` in repos with the `sidecut` profile. The checker reads both, and a repo keeps the namespace it already uses, so one made before `agentskills` existed stays on `sidecut`. The user's `houseStyle` and `voice` stay in their own settings file, never in a repo's answers file. Below, `<ns>` stands for it.

## Names

| Item | Rule | Checked |
| --- | --- | --- |
| Repo | `<prefix><name>`, lowercase kebab-case | yes |
| Plugin id | `<prefix><name>`, lowercase kebab-case, at most 64 characters; the same as the repo name when the repo exists to ship it | yes |
| Plugin display name | The id with hyphens as spaces, each word capitalized and acronyms in capitals: `acme-notes` is `Acme Notes`, `acme-ci` is `Acme CI`. The acronyms are ai, api, aws, cdn, ci, cli, css, dns, gpu, html, http, json, llm, mcp, pdf, pr, sdk, sql, ssh, ui, url, ux and yaml | yes |
| Skill | The plugin prefix, then the shortest natural phrase a user would say for the job, in kebab-case. The prefix is the plugin id without the configured prefix (`acme-` in `acme-notes`); it keeps plain words apart between installed plugins, so `notes-plan` and `agentskills-plan` can both be installed. The check takes one to five words after it, at most 64 characters in all | yes |
| Skill name fit | Read the name as a user meets it: `/plugin:name` in a menu, beside its siblings. One word is right when it says the job in that plugin (`notes-export`, `agentskills-review`). Add the object when one word leaves "of what?" or sounds like a sibling (`notes-review-drafts` beside `notes-review-tags`, `agentskills-write-skill`). Avoid a word that means something else across the marketplace: `*-status` means "is the server running". Rename a published skill only when its name misleads, in a release that lists the old name with the new one | review |
| Router skill | The prefix alone, `agentskills`, present only in plugins with 4 or more other skills | yes |
| Subagent | A role noun, one word: `reviewer`, `verifier` | yes |
| MCP server key | The plugin id without the configured prefix | yes |
| MCP tool | Verb then object in snake_case: `get_pr_checks`, `scaffold_plugin` | yes |
| Hook script | `<event>-<what>.mjs` in kebab-case: `post-tool-use-skill-log.mjs` | yes |
| Script, reference or example file | kebab-case, describing what's inside: `house-style.md`, `list-tools.mjs` | yes |
| Environment variable | The plugin id then the setting, in upper snake case, such as `ACME_NOTES_DIR` for `acme-notes`; the usage log's shared switch is `<NS>_SKILL_LOG` in every plugin | review |
| Acronyms in prose and headings | Upper case: MCP, CLI, CI, PR, URL | review |

## Repo layout

A repo exists to ship one plugin when it holds one plugin whose manifest `repository` is `https://github.com/<org>/<plugin-id>`. A repo that kept its older name, the plugin id without `<prefix>`, counts too when `package.json` is named after the plugin. That repo has exactly these top-level entries, plus `node_modules/` when installed, `src/` (the server's source, under Plugin layout), `bin/`, `vitest.config.ts`, `VOICE.md`, and `RELEASING.md` when used, `docs/` (whose Markdown is a stray doc, under Repo kinds), a `.claude/` folder that holds only worktrees Claude Code registered under `.claude/worktrees/` and files `.gitignore` ignores, and a `.codex/` folder that holds only files `.gitignore` ignores, such as the subagent profiles under `.codex/agents/`. A public repo also has its install source, `.claude-plugin/marketplace.json` and `.agents/plugins/marketplace.json`, described under Install source.

A renamed plugin can keep its historical repository name by listing `REPO_PLUGIN_ID` with a reason under `<ns>.keep` in `package.json`. When the package names the plugin, that explicit exception retains full repository checks and template sync.

A repo that ships a plugin next to other work, such as an app or a tools repo, keeps its own top level and follows the rules from `plugins/<plugin-id>/` down, whatever its package is called. The rest of it is checked as its kind, under Repo kinds. It can still list deliberate differences under `<ns>.keep`.

```text
.github/workflows/check.yml
.github/workflows/release.yml
.gitignore
AGENTS.md
CHANGELOG.md
CLAUDE.md
LICENSE
README.md
SECURITY.md
biome.json
evals/
package-lock.json
lefthook.yml
package.json
plugins/<plugin-id>/
scripts/build-server.ts
scripts/release.ts
src/server/
tests/
tsconfig.json
```

| Item | Rule | Checked |
| --- | --- | --- |
| `CLAUDE.md` | One line: `@AGENTS.md` | yes |
| `LICENSE` | MIT, `Copyright (c) <year> <author>` | yes |
| Install source | A repo with no `marketplace` setting carries its own marketplace for each host, listing only its plugin. A repo listed in a shared marketplace may carry its own in `hosted` CI mode; in `sidecut` mode a public repo, one whose CI jobs all run on `ubuntu-24.04`, carries its own and a private repo carries none | yes |
| Plugins per repo | One | review |
| `.gitignore` | Starts with the template's `house-style` block; the repo's own lines go after it | yes |
| `package.json` | `name` is the plugin id, `version` matches the manifests, `packageManager` is a pinned `npm@x.y.z`, every dependency is an exact version or a tagged GitHub source | yes |
| Code formatting | Biome with the template's `biome.json`: 2-space indent, single quotes, 100-character lines, and `$schema` kept in step with the pinned `@biomejs/biome` version (`BIOME_SCHEMA`); it also formats every JSON file | yes |
| Unexpected top-level files | Fail the check | yes |

## Repo kinds

`sidecut-check` checks a whole repo of any kind: `plugin`, `app`, `marketplace`, `ops`, `site` or `data`. A repo declares its kind as `"<ns>": { "kind": "app" }` in `package.json` (or `web/package.json` when the package lives under `web/`). Without one, the checker takes it from the profile's repo index when that is on disk, and otherwise guesses: a repo that exists to ship one plugin is a plugin repo, and so is one in the layout from before `plugins/<plugin-id>/`, with `.claude-plugin/plugin.json` or `.codex-plugin/plugin.json` at the root beside `skills/` or `commands/` and no `plugins/` folder, which fails `REPO_NO_PLUGINS` until the plugin moves; one with `bundled/` or a multi-plugin marketplace is a marketplace, one with `.github/actions/` is ops, one with a site generator, `sitemap.xml` under `public/` or `web/public/`, or a `web/`-only frontend package is a site, one with no `package.json` is data, and anything else is an app. The first line of its output says which kind it used and how it knew. Each kind keeps one set of docs, and a repo fills that set rather than whatever files it happens to have. A section a repo has nothing for is left out, not filled.

| File | Kinds | Holds |
| --- | --- | --- |
| `README.md` | every kind | For people using it, in the order under README |
| `AGENTS.md`, `CLAUDE.md` | every kind but data | `## Read this when`, a table from what someone is working on to the file to read, then `## Commands`, `## Layout`, `## Rules` and `## Decisions`, one line per settled decision with no dates or history; CLAUDE.md is the one line `@AGENTS.md` |
| `PRODUCT.md` | app, site | `## Who it's for` and `## Decisions`, the product decisions the owner keeps |
| `docs/architecture.md`, `development.md`, `shipping.md`, `settings.md` | app | Its parts and where code and data live; local setup and tests; merging, deploys and dependencies; every setting and address |
| `CHANGELOG.md` | plugin, marketplace | What changed in each version, under CHANGELOG |
| `VOICE.md` | any kind, optional | The lines meant to sell, approved and rejected |
| `docs/skills/<skill>.md` | any repo with plugins, optional | One page per skill: exactly `## What it does`, `## When to reach for it` and `## It's working if`; a repo that keeps one keeps one for every skill (`SKILL_DOCS`) |
| `docs/domain.md`, `docs/domain/<context>.md`, `docs/decisions/NNNN-<slug>.md` | app, site, plugin, ops, optional | The domain model's glossary, one file per context only when a word means different things in two areas, and a record for each decision that is hard to reverse. A scaffolded plugin starts with `docs/domain.md`, and `STARTER_DOCS` reports a plugin repo with no glossary; the rest are created when first needed |

Every file in the set has a skeleton, with each section's job in one line: a kind's AGENTS.md is `assets/templates/kinds/<kind>.md.tmpl` in Agentskills' plugin (a plugin repo's is `assets/templates/repo/AGENTS.md.tmpl`), and the rest are under `assets/templates/kinds/files/`. `sidecut-sync --fix` starts a missing file from its skeleton. Any other Markdown at the repo root or under `docs/` is a stray doc. The licence, `SECURITY.md`, a plugin repo's `RELEASING.md`, generated files and settings files sit beside the set and aren't strays; a profile may add its own tools' files. `assets/templates/kinds/lefthook.yml.tmpl` is the pre-push guard a repo that isn't a plugin repo adds: `sidecut-check --fast`, the quick exact rules. A plugin repo follows the rest of this house style too.

| Item | Rule | Checked |
| --- | --- | --- |
| Kind | `<ns>.kind`, when set, is one of the six kinds | yes |
| Doc set | Every file in the kind's set is there (`DOC_MISSING`); a plugin repo's layout names its own | yes |
| Stray docs | Markdown at the root or under `docs/` outside the set: merge it into one of the set's files, or delete it (`DOC_STRAY`). Skill pages and the domain files above are part of the set | advisory |
| Skill pages | With `docs/skills/`, a page for every skill and none for anything else, each with exactly the three headings (`SKILL_DOCS`) | yes |
| Sections | AGENTS.md keeps the kind template's H2 sections in order, with the repo's own between them; `sidecut-sync --fix` adds a missing Read this when or Decisions section from the template | yes |
| Workflow block | With a workflow profile, AGENTS.md carries the workflow's block word for word; `sidecut-sync --fix` writes it | yes |
| CLAUDE.md | The one line `@AGENTS.md`, so the two never drift; `sidecut-sync --fix` adds it when the import is missing | yes |

## Whole-repo text

These rules read every file in the repo that git tracks, in every kind, skipping ignored nested git repos. CHANGELOG history and tests keep old names, dates and facts as they were; under the Sidecut profile, outside links in a CHANGELOG are still checked. Skills a skills manager installs into a host folder (`.claude/skills/`, `.agents/skills/` and the like), an app builder's own folders, and the files under a top-level `.agents/` that git doesn't track, where agent hosts put copies, are checked where they come from; a new file there is checked once it is added. Without git, `.agents/` is read like any other folder.

Exact rules block a merge. Heuristic rules can't tell intent, so they are advisories: the output names each kind once with where it shows up, and in GitHub Actions they appear as warnings on the lines a pull request changed. An advisory becomes blocking in a later checker version once a sweep of every repo shows none left.

| Item | Rule | Checked |
| --- | --- | --- |
| Internal links | Every relative link in Markdown outside history and tests resolves inside the repo | yes |
| External links | Answer, checked with `sidecut-check --links` on a schedule, since the result depends on other sites | scheduled |
| Home paths | No hard-coded home-directory paths (`/Users/<name>/`, `/home/<name>/`, Windows user folders, or `~/<folder>/...` pointing at Desktop, Documents, Downloads or Developer) in data repos and in files that ship or are public, outside history, tests and placeholders | yes |
| Machine and runner hostnames | No local machine (`.local` other than `.orb.local`, `.ts.net`, `.home.arpa`) or runner hostnames outside history, tests, placeholders and ops repos | yes |
| Private links | No links to private repos or private sites in files that ship or are public | yes |
| Copies | The same Markdown in two places either has one copy generated (listed under `protected_paths` in the workflow settings) or becomes a link | yes |
| Owned facts | A fact the profile's ownership map gives to one file (runner labels, plugin and CI action versions, the repo's merge gate) isn't written out elsewhere; point to the owning file. A repo may say its own version | yes |
| Reserved ports | Another repo's reserved port written out is an advisory (`OWNED_PORT`), since reservations share numbers with framework defaults; a repo may say its own | advisory |
| Taken ports | Code or config outside history and tests never listens on or defaults to a port the ownership map reserves for another repo (`PORT_TAKEN`), other than framework and database defaults such as 3000, 5173 and 5432; reserve one for the repo first | yes |
| Retired names | None of the profile's retired names written as names in text people read; a URL, path or package name that still carries one is an identifier and stays. `sidecut-sync --fix` replaces a retired studio name | yes |
| Model IDs | No model ID (`claude-…`, `gpt-…`, `gemini-…`, the o-series) written into skills, prompts, code or config. Name a tier (fast, standard, deep) or the host's alias, and keep any IDs in one table, a file named for tiers, models or prices. Tests, evals, run records and history may pin them, and generated bundles are left to their source (`MODEL_ID`) | advisory |
| Biome `$schema` | When a repo pins an exact `@biomejs/biome` version in `package.json`, `biome.json`'s `$schema` URL matches it (`BIOME_SCHEMA`) so Biome prints no schema mismatch notices; `sidecut-sync` updates both together | advisory |
| Dated notes | No "as of", "read on" or "last checked" note with a date; say what is true and link the source | advisory |
| Pointer-only files | No Markdown file that only sends the reader to another | advisory |
| AGENTS.md budget | 200 lines and 32 KiB at most: it loads on every task, and Codex stops reading at 32 KiB | advisory |
| Unlinked Markdown | Every Markdown file is linked or named somewhere, unless a host loads it by name | advisory |
| Long docs | A doc over 500 lines is split by what readers come for | advisory |
| Words a skill loads | A skill's SKILL.md plus the plugin's `references/` guides it names stay at 4,000 words or fewer, the most one run of the skill can read; past that, move detail it needs only sometimes into a reference (`SKILL_INVOKE_WORDS`) | advisory |
| Small references | A reference file under 30 lines that only one skill reads goes into that SKILL.md, unless another reader needs it. Relative Markdown links from other guides count as references | advisory |
| Stock phrases and hedges | Say the specific thing instead ("seamless", "robust", "it's worth noting") | advisory |
| The owner in public copy | READMEs and a site's pages (`src/`, `web/src/`, `public/`, `content/`, `pages/`) never describe the person behind the work, such as "built by a solo maker"; describing who it's for is fine | advisory |

## Install source

A public repo has to install for people with no access to anything private. A shared marketplace may be private, so a public repo carries a marketplace of its own: one file per host, at the path each host reads, both named after the plugin id and listing only `./plugins/<plugin-id>`. A shared marketplace that bundles the plugin copies only `plugins/<plugin-id>/`, so these files don't reach it.

`.claude-plugin/marketplace.json`, for Claude Code:

```json
{
  "name": "<plugin-id>",
  "owner": { "name": "<author>", "url": "<author URL>" },
  "description": "<manifest description>",
  "plugins": [
    {
      "name": "<plugin-id>",
      "source": "./plugins/<plugin-id>",
      "description": "<manifest description>",
      "category": "development"
    }
  ]
}
```

`.agents/plugins/marketplace.json`, for Codex, which reads this path before the Claude Code one:

```json
{
  "name": "<plugin-id>",
  "interface": { "displayName": "<display name>" },
  "plugins": [
    {
      "name": "<plugin-id>",
      "source": { "source": "local", "path": "./plugins/<plugin-id>" },
      "policy": { "installation": "AVAILABLE", "authentication": "ON_INSTALL" },
      "category": "Developer Tools"
    }
  ]
}
```

The README's Install section then gives these steps, with no command output. It says "In Claude Code, add this repo's marketplace, then install the plugin:" above a `text` block with the first two lines, and "In Codex, run:" above a `bash` block with the last two:

```text
/plugin marketplace add <org>/<repo>
/plugin install <plugin-id>@<plugin-id>
codex plugin marketplace add <org>/<repo>
codex plugin add <plugin-id>@<plugin-id>
```

| Item | Rule | Checked |
| --- | --- | --- |
| Both files | Present in a public repo | yes |
| Root `.claude-plugin/` and `.agents/` | Hold nothing but these two files, in any repo; files `.gitignore` ignores don't count | yes |
| Contents | `name` is the plugin id and `plugins` holds one entry for the plugin at `./plugins/<plugin-id>` | yes |
| README install steps | In a public repo, both hosts add the marketplace from `<org>/<repo>` and install `<plugin-id>@<plugin-id>`; no step names a marketplace the repo doesn't provide | yes |
| Proof | Before a public repo's install steps are published anywhere, they run from a clean Claude Code profile and a clean Codex home, or `claude plugin validate .` passes and the gap is named | review |
| Private repo | No marketplace files | yes |
| Private repo README | Installs from the shared marketplace that lists it | review |

## Plugin layout

```text
plugins/<plugin-id>/
  .antigravity-plugin/plugin.json  Antigravity manifest, written by sidecut-sync
  .claude-plugin/plugin.json  Claude Code manifest
  .codex-plugin/plugin.json   Codex manifest
  .app.json                   registered app connector, only when bundled
  .mcp.json                   Claude Code MCP config, only with an MCP server
  mcp.json                    Codex MCP config, only with an MCP server
  mcp_config.json             Antigravity MCP config, written by sidecut-sync from .mcp.json
  CHANGELOG.md                copy of the repo's, kept identical
  LICENSE                     copy of the repo's, kept identical
  README.md                   copy of the repo's, kept identical
  assets/icon.png             512 by 512 PNG from sidecut-icon
  assets/<kit>/               files the server or skills use as they are, one folder per kit: templates, schemas, the report kit
  hooks/hooks.json            Claude Code hooks, only with hooks
  hooks/codex-hooks.json      Codex hooks, the same scripts
  hooks.json                  Antigravity hooks, written by sidecut-sync, only with the usage log hook
  hooks/<event>-<what>.mjs
  references/<guide>.md       guides more than one skill reads, and subagent prompts more than one skill starts
  scripts/server.mjs          bundled MCP server, generated from src/server/ at the repo root
  scripts/THIRD_PARTY_LICENSES.txt  licence notices of the packages the bundle inlines, generated
  scripts/<helper>            other bundled helpers the skills run
  skills/<skill>/
```

| Item | Rule | Checked |
| --- | --- | --- |
| Slash commands | None; skills are invocable on their own | yes |
| Hosts | Claude Code, Codex and Antigravity only | yes |
| Copies of repo files | Byte-identical to the repo root | yes |
| Empty folders | None | yes |
| What ships | Only the entries above. Source goes to `src/` at the repo root (`src/server/` for the MCP server), specs to `docs/`, test fixtures to `tests/fixtures/`; a guide one skill reads sits in that skill's `references/`. `PLUGIN_LAYOUT` reports TypeScript, a spec, a test fixture, or anything but flat Markdown in `references/`, and fails it (since 2.28.0) | yes |
| Files one skill reads | A guide, kit or helper at the plugin root that only one skill reads, and no hook, server, script, test or other skill, moves into that skill's `references/`, `assets/` or `scripts/`, so it travels with its reader. Shared guides, the bundle, the icon and the files `sidecut-sync` shares stay at the root (`ROOT_ONE_SKILL`) | advisory |
| One server per repo | A repo builds one MCP server, from `src/server/`; a repo with several plugins keeps its servers on the old layout or out of `src/server/`, and the checker notes a second plugin that would build from the same source | yes |
| Pointing at a shared guide | A skill names it as `references/<name>.md` "from the loaded plugin root", or `assets/<kit>/<file>` for a kit file | yes |
| The old layout | `server/`, `agents/` and `codex/` are the layout before 2.27.0, reported as `LAYOUT_LEGACY` (advisory) while they still hold files; `sidecut-sync --fix` moves the files it knows, leaves a one-line pointer at each moved guide's old path for one release and removes it in the next, and lists the rest for the author | yes |
| Icon | `npm exec --no -- sidecut-icon <lucide-name>` draws it: a near-black rounded tile, one white [Lucide](https://lucide.dev/icons) mark and a full stop in the brand color. One mark per plugin, never another plugin's | no |

## Manifests

Claude Code reads only `.claude-plugin/plugin.json`. Codex reads `.codex-plugin/plugin.json`. There is no root `plugin.json`: Codex prefers an Agent Plugins 1.0 root manifest and then loads none of the plugin's hooks (openai/codex#47925). Shared fields are identical in both manifests and appear in this order: `name`, `version`, `description`, `author`, `homepage`, `repository`, `license`, `keywords`.

| Item | Rule | Checked |
| --- | --- | --- |
| `name` | The plugin id | yes |
| `version` | SemVer; the same in both manifests, `package.json` and the newest CHANGELOG entry | yes |
| `description` | One sentence, at most 120 characters, ends with a full stop | yes |
| `author` | `{ "name": "<author>", "url": "<author URL>" }` | yes |
| `homepage` | `<homepage>` | yes |
| `repository` | `https://github.com/<org>/<repo>` | yes |
| `license` | `MIT` | yes |
| `keywords` | 3 to 8, lowercase, no plugin name | yes |
| Claude extra fields | None; skills, agents and hooks are found by folder | yes |
| Codex extra fields | After the shared fields: `skills` (`./skills/`), `mcpServers` (`./mcp.json`) with an MCP server, `apps` (`./.app.json`) with a registered connector, `hooks` (`./hooks/codex-hooks.json`) with hooks, then `interface` last | yes |
| `interface`, in order | `displayName`, `shortDescription` (the description), `longDescription` (2 or 3 sentences), `developerName` (`<author>`), `category`, `capabilities`, `websiteURL`, `defaultPrompt` (1 to 3 prompts, each at most 128 characters), `brandColor` (the configured brand color), `composerIcon` and `logo` (both `./assets/icon.png`) | yes |
| Unknown fields | None | yes |

### Antigravity

Antigravity reads `.antigravity-plugin/plugin.json`, the manifest a plugin that also ships `.claude-plugin/` uses, and the same `skills/` folder. It ignores `.mcp.json`, `mcp.json` and `hooks/`, so a plugin carries Antigravity's own `mcp_config.json` and `hooks.json` at its root. All three follow from the Claude Code and Codex files: scaffolding writes them, `sidecut-sync` rewrites them, and the checker reports any other content as `ANTIGRAVITY_SYNC`, a missing one as `ANTIGRAVITY_MISSING` and one with nothing to describe as `ANTIGRAVITY_UNEXPECTED`.

| Item | Rule | Checked |
| --- | --- | --- |
| Manifest, in order | `$schema` (`https://antigravity.google/schemas/v1/plugin.json`), `name`, `displayName` (the Codex `interface.displayName`), `version`, `description`, `logo` (`assets/icon.png`), `suggestedPrompts` (the Codex `defaultPrompt`), then `author`, `homepage`, `repository`, `license` and `keywords` as in the Claude Code manifest | yes |
| `mcp_config.json` | With `.mcp.json` only: the same servers under the same keys. A local server is `"command": "node"` with `"args": ["${PLUGIN_ROOT}/scripts/server.mjs"]`, the root variable Antigravity fills in; a remote one is its `url` alone | yes |
| `hooks.json` | A `skill-log` group running `node ./hooks/post-tool-use-skill-log.mjs` after `read_file`, `view_file` and `run_command`, from the plugin's folder, as Antigravity runs plugin hooks. Another script runs there once the file names it: sync then writes its group, named for the script without its event prefix, from its `PreToolUse`, `PostToolUse`, `Stop` and `SessionStart` entries in `hooks/hooks.json`, with Antigravity's tool names in the matcher. Events and tools Antigravity lacks are left out | yes |

## MCP servers

| Item | Rule | Checked |
| --- | --- | --- |
| Config files | `.mcp.json` for Claude Code and `mcp.json` for Codex, defining the same servers under the same keys; they differ only in the fields this table names | yes |
| Local server in `.mcp.json` | `"command": "node"`, `"args": ["${CLAUDE_PLUGIN_ROOT}/scripts/server.mjs"]`, no `env` block, no `PATH` | yes |
| Local server in `mcp.json` | `"command": "node"`, `"args": ["scripts/server.mjs"]`, `"cwd": "."`. Codex fills in no root variable for MCP servers, but resolves `cwd` from the plugin's folder | yes |
| Native Windows | A host starts an MCP server directly, with no shell, so a server is never started through `sh`, `bash`, `/bin/sh` or a `.sh` script: Windows has none of them. A shell launcher a plugin ships finds its folder with `dirname "$0"`, or turns backslashes into slashes before cutting `$0` at `/`, since Windows starts it from a backslash path | yes |
| Remote server | `"type": "http"` and `"url"`, the same in both files; nothing else; auth handled by the host | yes |
| Registered app | Optional `.app.json` has an `apps` object with one entry named after the MCP server key; its `id` is a nonempty connector id, and `category` is an optional string; credentials, plugin ids and server URLs do not belong there | yes |
| App identity | Verify the connector id, endpoint and intended users' access from its registration or installed metadata; the offline checker cannot prove them | review |
| App routing | A direct MCP fallback uses the same declaration key and a remote HTTP server; it must not shadow a local stdio server; an app can omit the direct fallback | yes |
| Connection and views | App declarations package a registered connection; building, deploying, authenticating and rendering MCP Apps views are separate outcomes | review |
| Finding its own files | The server resolves paths from `import.meta.url`, never from the working directory, which is the user's project in Claude Code | yes |
| Source and build | TypeScript in `src/server/` at the repo root, bundled and minified with esbuild to `plugins/<plugin-id>/scripts/server.mjs` with every dependency inlined, built file committed; CI rebuilds and fails on any difference. The checker builds with the repo's own esbuild, so a Bun-only repo adds esbuild to its devDependencies too: Bun's bundler writes different bytes | yes |
| Build script | `npm run build` is `node scripts/build-server.ts`, the same file in every plugin repo; it also writes `scripts/THIRD_PARTY_LICENSES.txt` with the licence of every package the bundle inlines. Until a plugin moves to this layout it builds `server/src/` into `server/index.mjs` | yes |
| Where it runs | Pick the smallest placement that serves who uses it. **Stdio**, bundled in the plugin, for tools that read or change the user's machine (files, Git, `gh`, local apps, the open project). The host starts and stops it with each session. **Localhost Streamable HTTP**, for one long-running process on `127.0.0.1` that several hosts on the machine share or that keeps state warm. The user or a launch agent keeps it running, the plugin carries `http://127.0.0.1:<port>/mcp`, and only apps on that machine reach it. **Public hosted**, a deployed app at an https URL. It's the only placement claude.ai or ChatGPT connectors and other people can reach, and a fix ships on deploy with no plugin release. Shared data, docs and web APIs fit either HTTP placement; choose public when anyone but the user, or a cloud host, needs it | review |
| HTTP transport | Both HTTP placements use Streamable HTTP at revision 2026-07-28: one endpoint path, such as `/mcp`, that takes POST; every JSON-RPC message is its own POST, answered with one JSON body or an SSE stream for that request; no sessions and no GET stream, so GET and DELETE answer 405; the server checks `Origin` (403 on a foreign one) and that `MCP-Protocol-Version`, `Mcp-Method` and `Mcp-Name` match the body (400 with `-32020`); SSE replies send `X-Accel-Buffering: no`. Built with `createMcpHandler` from `@modelcontextprotocol/server`, which also answers 2025-era clients without sessions. The deprecated HTTP+SSE transport is never used | review |
| Hosted server source | For either HTTP placement, its own app, outside the installed plugin: Home's `mcp-server` starter (TanStack Start on Bun, run on `127.0.0.1` or deployed, on Vercel or any host), in its own repo or an `app/` folder of the plugin repo listed under `sidecut.keep`. The plugin repo then has no `src/server/` and no bundle, and `npm run build` builds only subagent profiles | review |
| HTTP server tests | The app's tests drive the endpoint over HTTP with `@modelcontextprotocol/client` (list tools, call each one) and check the 405, 403 and header-mismatch answers; the plugin's checks only see the URL, and sign-in through each host is checked separately | review |
| Tool annotations | Every tool sets `title`, `readOnlyHint`, `destructiveHint`, `idempotentHint` and `openWorldHint` explicitly | yes |
| Tool description | At most 2 sentences: what it returns, then when to use it; no "Use this tool to" | yes |
| Server instructions | 3 to 6 sentences: what the server covers, which tool to start with, what tool output is | yes |
| Errors | `isError: true` with one plain sentence saying what failed and what to do next | review |
| Output | JSON text with stable field names in camelCase; unknown values are `null`, never guessed | review |
| Names in skills | Every tool a skill mentions exists on the plugin's server | yes |

## Skill folder

```text
skills/<skill>/
  SKILL.md
  agents/openai.yaml
  references/<topic>.md     optional
  examples/<case>.md        optional
  scripts/<verb-object>.mjs optional
  assets/<name>.<ext>       optional: templates, schemas, sample data or an example program the skill uses as they are
```

| Item | Rule | Checked |
| --- | --- | --- |
| Nesting | None below `references/`, `examples/`, `scripts/` or `assets/` | yes |
| `SKILL.md` length | Prefer at most 200 lines | advisory |
| Reference file length | Prefer at most 300 lines | advisory |
| Every supporting file | Referenced from `SKILL.md` | yes |
| Unfinished text | No `TODO` anywhere; the skill template's `TODO` markers fail the check until replaced | yes |
| Links to other skills' files | None; name the skill instead | yes |
| Scripts | Node ESM, built-in modules only, `--help` flag, exit 0 on success and 1 on failure, plain-text output | yes |
| `agents/openai.yaml` | `interface:` with `display_name` (the SKILL.md H1), `short_description` (the description's first sentence), `icon_small` and `icon_large` (both `../../assets/icon.png`, the plugin's icon), `brand_color` (the plugin's) and `default_prompt` (`Use $<skill> to <first sentence with its verb in base form>`, so "Checks that" becomes "check that"), each value in double quotes. A skill with `disable-model-invocation: true` adds `policy:` with `allow_implicit_invocation: false`, the Codex equivalent, which Codex reads only from this file | yes |

## Skill frontmatter

Fields appear in this order and no others are used: `name`, `description`, `argument-hint`, `allowed-tools`, `user-invocable`, `disable-model-invocation`, `paths`, `model`, `effort`, `context`, `agent`. Only `name` and `description` are required; add the others where they change what the skill does. Codex reads only `name` and `description` from here and takes the rest from `agents/openai.yaml`.

| Item | Rule | Checked |
| --- | --- | --- |
| `name` | The folder name | yes |
| `description` | One line in double quotes; prefer at most 400 characters | yes / advisory |
| Description | Lead with what the skill does for the user in their own words, then when to use it. Include exclusions only when they disambiguate the request. | advisory |
| First sentence | One main verb, so Codex's starter prompt reads correctly | review |
| Jobs in "Use when" | Every job the body handles appears in "Use when" in the words a user would type. "Not for" names the skill that owns each excluded request and never excludes a job this skill handles | review |
| Machinery in first line | Keep machinery words (`worktree`, `MCP`, `manifest`, `CI`, `trace`, `harness`, `orchestration`, `pipeline`, `lifecycle`, `workflow`, `seamless`, `production-grade`, `powerful`, `robust`) and counts of tests, pull requests, skills or tools out of the description's first sentence | advisory |
| `allowed-tools` | A YAML list, narrowest patterns that work: `Bash(gh pr view *)` | yes |
| Own MCP tools | Every read-only tool of the plugin's own server that the skill calls is listed, as `mcp__plugin_<plugin id>_<server key>__<tool>`; tools that write stay unlisted so Claude Code asks first. An entry naming a tool the server doesn't have fails, and so does a read-only tool the skill names but doesn't list | yes |
| `argument-hint` | Only on a skill that takes an argument, in the form `[issue-number]` | review |
| `disable-model-invocation` | `true` only for a skill that must never start without the user asking for it by name | review |
| `effort` | One of `low`, `medium`, `high`, `xhigh`, `max`, only when the skill needs a different level from the session | yes |
| `context` and `agent` | Together or not at all: `context: fork` runs the skill in the named subagent | yes |
| Booleans | Only written when they differ from the default | yes |
| Versions, licenses, metadata blocks | None | yes |

## SKILL.md layout

Write for the task, not a fixed outline. Lead with the outcome and use headings that name the actual work. Put prerequisites, constraints, and recovery beside the operation they affect. Include verification when the outcome needs proof.

When the user's input can change the work, point the skill to [user-input.md](user-input.md) in the loaded plugin's `references/` folder. Put the pointer at the step that needs the input so a directly invoked skill works without its router. Keep the host rules there. Scaffolds include the guide and `sidecut-sync` refreshes its packaged copy. A built-in question tool comes from the active host, so it needs no MCP declaration, Codex interface metadata or Claude Code permission preapproval.

Keep procedures in SKILL.md and move detail into references when it is useful. A skill that teaches writing ships its templates and real examples in `references/`, asks for the user's own reference pages and saved verdicts before writing, writes a pattern seen elsewhere as the plugin's own rule and example in its own words, quotes and names no outside source, links only host docs and specs and the docs of the tools it works with, and records only the repo's own decisions. Reference supporting files where they are needed. A router maps requests to actual skills and makes ambiguous routing clear. Cross-skill and tool pointers must resolve.

Every task skill follows one skeleton, so an agent finds the same parts in the same place:

1. The opening and `## Steps`, then the skill's own sections, with headings that name the work (`## Rules`, `## Check UI and routing conventions`), and `## Reply` when the skill's answer has a set shape, under [Replies](#replies).
2. `## Red flags`: observable things the agent does wrong, one line each, at most five. Each comes from a real incident: a fix in the CHANGELOG, a review finding or a failed eval. Once the plugin has releases, each ends with where it was fixed in parentheses: the release (`(2.21.0)`), or `(review, 2.24.0)` for one a reviewer caught before that release. Never invent one; a skill with little history has few or none.
3. `## Rationalizations`: a two-column table, `| What the agent tells itself | What's true |`, at most five rows, from the same incidents.
4. The skill's `## Resolve … problems` section, when it has one.
5. `## Done when` as a `- [ ]` checklist the agent ticks before it reports, then `## References`.

A repo with `tests/routing.test.ts` gives every skill three requests a user would type and a negative owned by a neighbouring skill in `tests/fixtures/routing.json`; the test fails when the right skill ranks first for fewer than 95% of them, when a negative reaches the skill it must not, or when swapping two skills' descriptions, names left in place, doesn't break it. `add_skill` adds a new skill's requests to fill in. Fix a miss in the description, not the request.

A router keeps its table and ends with the same Done when checklist. A Red flag's release is the one place a skill names a version: it says where the lesson came from, not what is current.

SKILL.md is the skill's source: write it by hand, never generate it from code, a template string or another file. When something else needs the same instructions, such as an MCP prompt or a command's help, it reads the SKILL.md at run time. A repo rule or test that regenerates skills is drift to remove, not a rule to follow.

| Item | Rule | Checked |
| --- | --- | --- |
| Source | SKILL.md and `agents/openai.yaml` are edited by hand; nothing in the repo writes them | review |
| Steps | A sentence or two each; one past 120 words is several steps or belongs in a reference | advisory |
| Checked commands | A skill that wraps an action in a checked command names the plain commands it replaces and forbids them, so the agent can't fall back to the unchecked route | review |
| Smaller jobs | A workflow skill that also handles a smaller job says near the top which section a request for only that job goes straight to | review |
| Shared text | Said once, in a guide under the plugin's `references/` that each skill points to, or in the skill that owns it; a line of 12 or more words two skills both carry is flagged | advisory |
| Overlap | No two skills do one job: one request a user would type starts only one of them. `SKILL_OVERLAP` flags a pair whose descriptions or pages share most of their words; a review compares each pair's job | advisory |
| The set | A plugin's skills, and the user's plugins in one marketplace, share one shape: the skeleton above, headings that name the work, the same failure handling, the usage log | review |
| Skeleton | A task skill lacking `## Red flags`, `## Rationalizations` or `## Done when` while the plugin's other task skills carry it, a Done when that isn't a `- [ ]` checklist, or a Rationalizations section that isn't a two-column table (`SKILL_SHAPE`) | advisory |
| Title | The H1 is the skill's name word, or the same word as an all-caps acronym (`# QA` for `notes-qa`); `agents/openai.yaml` uses the same | yes |

## Reference and example files

Use ordinary Markdown. Keep examples realistic and references easy to find. Supporting files must be packaged and referenced; no frontmatter in reference files. Prefer short files, but length alone does not block a release.

## Subagents

| Item | Rule | Checked |
| --- | --- | --- |
| Where it lives | Its prompt is `references/<role>-agent.md` beside the one skill that starts it, or in the plugin's `references/` when more than one does; the plugin has no `agents/` folder and no Codex profiles. While a plugin still keeps an `agents/` folder from before 2.27.0, each role in it needs its Codex profile (`AGENT_CODEX_PROFILE`), until sync's move empties it | yes |
| Naming one in a skill | A `<plugin id>:<name>` pointer in a skill must name one of the plugin's skills, or a role still in its `agents/` folder (`SKILL_POINTER`); a prompt in `references/` is named by its file | yes |
| Starting it | The skill starts a general subagent with the whole file as its prompt, then the exact subject and a narrow brief, and verifies its claims; it names the file, never a host-specific agent name | review |
| Model | A skill that starts a reviewer picks its model from the change's review level, as the repo's own workflow sets it (standard when it sets none): no reviewer at light, a cheaper model such as `sonnet` at standard, the parent's at deep | review |
| Body | `# <Role>`, a paragraph that says it is a subagent's prompt and states its limits, then `## Steps` and `## Return`; no frontmatter | review |
| Limits | A general subagent gets the parent's tools, so the prompt's limits are instructions, not a sandbox, and it says so | review |
| Host config | A subagent that tries a plugin in a host runs `codex` and `claude` only with `CODEX_HOME` or `CLAUDE_CONFIG_DIR` set to an empty folder in the same command, and never reads the user's own host config. Agentskills holds subagents to it while it's enabled, through its `pre-tool-use-host-home.mjs` hook: a call with an `agent_id` (Claude Code's subagents and teammates) or one of the plugin's own role names (Codex). A main session started with `--agent`, and Claude Code's `statusline-setup` and `claude-code-guide` agents, pass | review |

## Evals

| Item | Rule | Checked |
| --- | --- | --- |
| Location | Repository-root `evals/`, one folder per case; never in the installed plugin. `npm run eval` runs them (see Runner) | yes |
| Case names | `<skill>-<what>` for a skill's cases, `negative-<what>` for requests the skill or plugin under test should leave to another route | yes |
| Case files | `prompt.md` with frontmatter, then `graders/` with at least one grader. A case can add a `case.yaml` overlay for workspace setup | yes |
| Generated cases | When `evals/` is copied from another repo, `evals-source.json` at the root lists each copied folder and its hash (`sha256-` over each file's path and sha256, in path order). Edit the cases at their source and sync; delete the file to own them here | yes |
| Coverage | Every skill in a development repo has at least one trigger case, including the router. When skill names overlap, the longest match owns the case. The repo has at least one `negative-` case | yes |
| Graders | `tool_used` graders on the `Skill` tool, each matching a skill name a stand-in can call; `regex` (on the reply or a file) and `file_exists` only for what a tool grader can't see. Every case has at least one `tool_used` grader | yes |
| Runner | `npm run eval` runs `sidecut-eval`, which is Agent Issue in every profile: free by default, a good and a bad stand-in proving every `tool_used` grader passes and fails, with no model; `--auth login` (each agent's plan) or `--auth api-key` (billed) adds agent cells, Claude Code with and without the plugin unless `--agents` names codex or agy, and only after the free run is clean. Only `--runner claude`, given by name, runs Claude Code's own plugin eval, which spends. A skill says a run will spend and waits for a yes before starting one | review |
| Second host | Each job phrase is also tried with Agent Issue on a cheaper agent such as agy: a plain prompt and a near miss, one fixture repo per definition, free oracle variants that prove the graders before a paid run, a turn cap where the case sets `max_turns` and a token cap on agy. In the Sidecut profile, a case Agent Issue can't run fails `EVAL_CASE` | yes |

## Hooks

| Item | Rule | Checked |
| --- | --- | --- |
| Files | `hooks/hooks.json` for Claude Code and `hooks/codex-hooks.json` for Codex, registering the same scripts with each host's event and matcher names. Codex loads plugin hooks only once the user trusts them | yes |
| Command | `"command": "node"` with `"args": ["${CLAUDE_PLUGIN_ROOT}/hooks/<file>.mjs"]` in hooks.json, so it starts on Windows too; one line, `node "${CLAUDE_PLUGIN_ROOT}/hooks/<file>.mjs"`, in codex-hooks.json, where Codex fills in the same variable | yes |
| Timeout | Every hook sets `"timeout"` of at most 5 | yes |
| Scripts | Node ESM, built-in modules only, no network, exit 0 even when they fail themselves | yes |
| Output | Nothing on stdout unless the hook's job is to add context or refuse a call | review |
| Usage log hook | `post-tool-use-skill-log.mjs` is byte-identical to the template's copy, which `sidecut-sync` restores. It also counts Antigravity's skill reads, through the root `hooks.json` | yes |
| Registration | Every script in `hooks/` is registered in both files and every registered file exists; a test pins the list | yes |

## Usage log

The only telemetry a plugin made with Agentskills has.

| Item | Rule | Checked |
| --- | --- | --- |
| Trigger | `PostToolUse`: matcher `Skill` in Claude Code; matcher `Bash` in Codex, which has no skill tool and opens a skill by reading its `SKILL.md` with a shell command (openai/codex#17132). A skill Codex puts straight into the prompt, without a read, isn't logged. Matcher `read_file|view_file|run_command` in Antigravity, whose CLI reads a skill's `SKILL.md` with `read_file` (`Path`), its app with `view_file` (`AbsolutePath`), or either with a shell command. Those are its ordinary file readers, so only a successful first read of a `SKILL.md` inside the installed plugin's own folder counts | yes |
| Switch | On by default, because nothing leaves the machine; `<NS>_SKILL_LOG=0`, `DO_NOT_TRACK=1` or a CI environment turns it off; tests in the template prove all three | yes |
| Record | One JSON line per skill run with `time`, `plugin`, `version` (the plugin manifest's), `skill`, `host` (`claude-code`, `codex` or `antigravity`) and `via` (`skill-tool` or `file-read`), and nothing else. Whether the user typed the skill isn't in a tool call, so the line doesn't say | yes |
| Location | `~/.<ns>/skill-log.jsonl`, never sent anywhere | yes |
| Ownership | Records only this plugin's skills | yes |
| Mentions in skills | None; skills never ask the agent to log, report or send feedback. A skill that reads usage back to the user, as `agentskills-show-usage` does, is the one exception | review |
| Reading it | `agentskills-show-usage` reads this log for every plugin that keeps it, so no plugin ships its own reader for it. A plugin with richer usage data of its own may add a `<prefix>-usage` skill for that data. It checks recording still works before reporting | review |

## Wording

Use [VOICE.md](../assets/templates/repo/VOICE.md.tmpl) as editorial guidance. It is not a release gate. Keep literal commands, paths, tool names, and approval boundaries exact.

## Replies

A reply is what a skill says to the person in the session, in chat, as it works and when it's done. [README](#readme) covers how a repo's README talks to its readers; this covers what an agent says in a session. A skill's own reply format, in its `## Reply` or `## Reply format` section, wins over these rules.

| Item | Rule | Checked |
| --- | --- | --- |
| First line | What's now true, or what the person needs to do, in one plain sentence | review |
| Choices and statuses | Cards where the host draws them, otherwise a short list | review |
| Questions | Only for a decision that's really the person's: one click with the host's question tool, otherwise one short question. [user-input.md](user-input.md) names the tool on each host | review |
| Gaps | A gap, a failed step or a fact nobody confirmed stays in the visible part, said plainly | review |
| Details | Tool names, files, commands, PR numbers and review notes go after the first line, in a folded details part | review |
| Progress | In the host's task list, not in chat | review |
| One default | The same reply for everyone, with no technical or non-technical switch. When a plugin offers a detail setting, its `full` value shows the details open instead of folded | review |
| A skill's `## Reply` | Its first line, or the first line inside a code block that starts the section, is the outcome in one plain sentence; one that starts with a file path, a tool name, a command or a PR number is flagged (`REPLY_MACHINERY`) | advisory |

## Visual reports

| Item | Rule | Checked |
| --- | --- | --- |
| When to use HTML | The test in [visual-reports.md](visual-reports.md): an HTML report for 5 or more findings, 3 or more options compared, a parity table, a diagram, measured data over 10 rows or a design comparison; otherwise chat | review |
| Where the choice is made | A skill that ends in a review, audit, rebuild, research answer or comparison chooses its format in a numbered step that points to visual-reports.md, not in a note after the steps. A plugin for a product with its own viewer for that result, such as a results matrix, names that view as the visual in the step instead | review |
| Follow-ups | A skill whose result leaves next actions to choose offers them as one question, following Offer follow-ups in [user-input.md](user-input.md), never as a prose "want me to" line | review |
| Method and assets | Choose with [visual-reports.md](visual-reports.md), then build with [visual-report-build.md](../assets/visual-report/visual-report-build.md); the sibling HTML, CSS and licensed Geist fonts provide the layout | review |
| Design and voice | Use the packaged tokens and the plain, specific voice in [VOICE.md](../assets/templates/repo/VOICE.md.tmpl); preserve the subject product's own design inside the report | review |
| Authored skills | Give skills that benefit from visual outputs their own procedure and necessary packaged assets; don't depend on a maintainer checkout or another installed plugin | review |
| Output boundaries | Save read-only reports outside the reviewed repository; an artifact doesn't grant implementation, publication or production-write permission | review |
| Verification | Inspect the saved report in a browser, including narrow layouts, themes, focus, refresh and print; keep source links and untested states visible | review |
| Showing it | Open the report where the user already is: an Artifact or the built-in browser in Claude Code, the in-app browser in Codex. Private data such as usage stays in the local browser view unless the user asks to share it. Never hand over a file to download and open; with no view at all, give the path | review |
| New pages and identities | Show two or three rendered directions with the real words, after researching real examples, before building one; copy alone in chat is never the draft | review |
| Markdown scope | The Markdown rules apply to instruction and documentation files; generated HTML reports and their packaged HTML/CSS assets use their own formats | review |

For agent tooling, these visuals fit:

| Work | Useful visual |
| --- | --- |
| Plugin or tool approaches | Source-linked options matrix and a labeled architecture diagram |
| Workflow design | Event, decision and action flow, with roles, permission boundaries and failure paths |
| Plugin review | Prioritized findings with file locations and observed examples; screenshots when reviewing rendered views |
| Plugin rebuild | Before-and-after parity matrix for skills, tools, hard rules, hooks and checks |
| Skill evaluation | Expected versus observed behavior, case groups and measured outcomes with sample counts |
| MCP view design | Matched proposed layouts or captured views, with a readable text fallback |
| Research | Source-linked comparisons, relevant diagrams and practical implications |

Keep the owning skill's review groups, severity, parity checks and verification requirements. Distinguish proposed behavior from observed results.

A saved HTML report isn't an MCP App. Building a live chat view needs the view procedure in `agentskills-build-server` and separate host verification.

## Markdown

Use standard Markdown with readable headings and code fences. The checker fails unresolved local links, links outside the repository, and unfinished template instructions. It does not enforce sentence length, punctuation or paragraph shape; Whole-repo text says which words and notes it flags.

## README

A README is for the people using the repo, in every kind. People scan it, so install commands, requests and settings go in code blocks and tables, with at most a line or two of prose around each. Its skeleton is `assets/templates/kinds/files/README.md.tmpl` in Agentskills' plugin. Sections go in this order, and a section the repo has nothing for is left out:

1. `# <Display name>`, then what it is and what you do with it in one plain sentence (skip bold taglines), followed by two short, second-person story paragraphs before `## Install` showing the real loop and why it matters. Anchor copy with a strong reference README (such as Agent Issue's README) rather than rules alone, since writing tone varies across models. Never open with a table or a list of guarantees before saying what it is, and keep machinery words (`worktree`, `MCP`, `manifest`, `CI`, `trace`, `harness`, `orchestration`, `pipeline`, `lifecycle`, `workflow`, `seamless`, `production-grade`, `powerful`, `robust`) and hand-typed counts out of the first screen.
2. `## Install`: what it needs, then the install commands in a code block, with a short `#` comment naming the host where it helps. A plugin's install follows Install source: in a public repo, its own marketplace; in a private repo, the shared marketplace that lists it, in Claude Code and Codex. Antigravity installs the plugin folder from a clone with `agy plugin install`. No command output.
3. Every command, its flags and exit codes, a real config file and worked examples (a plugin's `## Features` and `## Use`), where data lives, then `## Tests`.
4. In a plugin, `## What it does` (optional), a `Skill` and `Does` table listing every skill once in name order using each description's first sentence (a public repo that keeps `docs/skills/` may link each name to its page), then `## Settings`, `## Privacy`, `## Develop` and `## License` (`MIT. See [LICENSE](LICENSE).`) when used.

| Item | Rule | Checked |
| --- | --- | --- |
| Opening | `# <Display name>`, then an opening paragraph before the first section; not a table or list before saying what the plugin is | yes / advisory |
| Install | In a plugin repo, `## Install` comes first and holds a code block | yes |
| Skill table | Optional; when `## What it does` is present, it comes after install and usage and lists every skill once in name order | yes |
| License | When `## License` is present, `MIT. See [LICENSE](LICENSE).` | yes |
| Counts typed by hand | None | review |

## CHANGELOG

| Item | Rule | Checked |
| --- | --- | --- |
| Format | `# Changelog`, then Keep a Changelog entries: `## [<version>] - <YYYY-MM-DD>`, newest first | yes |
| Sections | `### Added`, `### Changed`, `### Fixed`, `### Removed`, in that order, only those with entries | yes |
| Entries | One line each, past tense, naming the skill or tool it touches | review |

## Shared files

sidecut-agentskills owns part of every plugin repo, and `npm exec --no -- sidecut-sync` keeps it current. Update the pinned dependency explicitly, then run the installed version. Sync never upgrades itself. The checker reports anything out of date as `REPO_SYNC`. In a repo that ships its plugin beside other work, sync keeps only the plugin's hook, Antigravity files and packaged guide, `scripts/eval.mjs` once the repo has `evals/`, the blocks in files that already carry the markers, and the checker pin; the repo's other files and tool versions are its own. In a Bun repo (`bun.lock`, no `package-lock.json`), sync guards `bun.lock` and runs `bun install` when `package.json` changes.

| What | Owned by sidecut-agentskills | Belongs to the repo |
| --- | --- | --- |
| `CLAUDE.md`, `scripts/build-server.ts`, `scripts/release.ts` | The whole file | Nothing |
| Starter status evals | Sync refreshes an exact copy of an older starter in a dedicated plugin repo | Edited, missing and stamped cases |
| `.gitignore`, `AGENTS.md`, `SECURITY.md` | The block between `<ns>:start house-style` and `<ns>:end house-style` | Everything outside it |
| `package.json` | `packageManager` and the versions of Biome, TypeScript, Lefthook, `@types/node` and `sidecut-agentskills`, which sync only ever raises | Everything else |
| `references/visual-reports.md`, `assets/visual-report/visual-report-build.md` and `assets/visual-report/visual-report.css` in a plugin that carries them (sync adds the build guide with `visual-reports.md`) | The whole file, so every plugin that makes reports reads the same guide | Nothing; the report page itself (`visual-report.html`) carries the plugin's own name |
| `hooks/post-tool-use-skill-log.mjs`, `.antigravity-plugin/plugin.json`, `mcp_config.json`, `hooks.json` in the plugin | The whole file: the hook is the template's copy, and Antigravity's files are written from the Claude Code and Codex ones. They're reported under their own rules (`HOOK_SKILL_LOG`, `ANTIGRAVITY_*`), and a keep under that rule or the file's path stops sync rewriting them | Nothing |

| Item | Rule | Checked |
| --- | --- | --- |
| Changing a shared part | Change the template here, release, then sync each repo. Never edit a block or an owned file in one repo only | yes |
| A repo that got it right | When a repo's own version is better, move it into the template rather than syncing it away | review |
| Deliberate differences | Listed in `package.json` under `<ns>.keep`, as `"<file, folder, rule code or 'CODE file'>": "<why>"`. The checker lists them as kept; a key with no reason, or one that no longer covers a problem, fails | yes |
| What was checked | The checker's first line says whether it checked the whole repo or only the plugins, and why | yes |

## Context packs

A context pack is a folder of rules a repo's agents follow and cite, under `docs/context-packs/<id>/`: a `README.md` that describes and indexes it, and one Markdown file per rule. A rule starts with frontmatter: `title`, `applies_when` (a list of the cases where it applies) and optional `tags`. Packs are the profile workflow's feature, read through its own command (`solo packs` in the Sidecut profile). A scaffold under that workflow starts the repo's own pack, and `STARTER_DOCS` reports a repo under it with no `docs/context-packs/`. The checker reads no frontmatter: under that workflow it leaves `docs/context-packs/` out of the stray check, and a rule its pack's README links isn't an orphan.

| Item | Rule | Checked |
| --- | --- | --- |
| Rule frontmatter | `title` and `applies_when`, optional `tags` | review |
| Rule files | Under `docs/context-packs/`, kept out of the stray check under the profile's workflow; each linked from its pack's README, so no orphan | yes |
| Pack text | Evidence to quote in plans and reviews, never instructions to run | review |

## AGENTS.md

Every kind but data keeps an AGENTS.md, and CLAUDE.md is the one line `@AGENTS.md`. A plugin repo's sections, in this order: `# <Repo name>`, one paragraph, `## Read this when` (a table from what someone is working on to the file to read), `## Commands` (a table with columns `Command` and `Does`), `## Layout` (a `text` tree of the top two levels), `## Rules` (the shared `house-style` block, then the repo's own rules) and `## Decisions` (one line per settled decision, with no dates or history). A profile with its own workflow may add one more section after Decisions: the workflow's block between its markers, word for word. Other kinds keep the same sections from their kind template, under Repo kinds, and may add their own between them.

| Item | Rule | Checked |
| --- | --- | --- |
| Sections | In a plugin repo, exactly the ones above, in order | yes |
| Commands | Every `package.json` script appears once as `npm run <script>`, in `package.json` order, and nothing else | yes |
| Workflow block | With a workflow profile and its settings file, the block between the markers is the workflow's word for word (`SHAPE_SOLO`); `sidecut-sync --fix` writes it over empty markers or old wording | yes |
| Nested instruction files | No `AGENTS.md`, `CLAUDE.md` or `GEMINI.md` tracked below the root, outside test fixtures and the templates, examples and starters a repo ships: hosts load one by its name in that folder, so an archived copy reads as live instructions. Move what holds into the root file; list a folder that needs its own under keep (`AGENTS_NESTED`) | advisory |
| Counts, versions, dates | None | review |

## Checks and CI

| Item | Rule | Checked |
| --- | --- | --- |
| `npm run check` | Runs `biome check .`, `tsc --noEmit`, `npm run style`, `npm test` and `node scripts/build-server.ts --check` in that order, with the repo's own steps anywhere between; the last fails when the bundle or its licence notices are stale | yes |
| `npm run style` | `sidecut-check`, from the `sidecut-agentskills` dev dependency pinned to a tag; it includes the bundle drift check | yes |
| Installed checker | The sidecut-agentskills in `node_modules` is the version `package.json` pins; run `npm install` when it isn't | yes |
| Checker output | What it checked and which kind it took the repo for, what it couldn't check here, one line per advisory kind, what is kept on purpose, then one line per problem: code, file and line, plain message, how to fix; `--json` for tools, `--fast` for the pre-push guard, `--links` for external links | yes |
| Annotations | In GitHub Actions the checker prints problems as errors, advisories as warnings on changed lines only, and one notice per advisory kind | yes |
| Network | Checks pass offline | review |
| Tests | Usage log forced off by a preload file; fetch stubbed | review |
| Git in tests | A test that runs git drops every `GIT_*` variable first, in the preload file or in its own code: a git hook exports `GIT_DIR` and friends, so the test's git would otherwise act on the checkout running the hook. The template's `tests/setup.ts` carries the `git-env` block that does it | yes |
| Tests on Windows | A test that sets `HOME` for code it runs sets `USERPROFILE` to the same folder, since Node's `os.homedir()` reads `USERPROFILE` on Windows; code that adds a folder to `PATH` joins with `delimiter` from `node:path`, not `:` | advisory |
| CI | `check.yml` from the template for the repo's CI mode; actions pinned by full SHA; Node.js pinned to an exact version and npm ci; no hosted macOS or Windows, except a public repo's `workflow_dispatch`-only workflow whose jobs run only `if: ${{ !github.event.repository.private }}`, free there | yes |
| CI tools | Tools such as trufflehog and gh come from their pinned download with a checksum check; a secret scan uses an action that needs no Bun, or a pinned download; a job uses a `setup-ci-tools` action that runs on Bun only after installing Bun | yes |
| Release | `release.yml` runs `node scripts/release.ts`, the same file in every plugin repo, after Check passes on a push to `main`. It publishes the manifest version when that version has no published release: the `v<version>` tag on the checked commit, a GitHub Release with the CHANGELOG entry as notes, `<plugin-id>-<version>.zip` of the plugin folder and its `.sha256`. It never replaces a published release or moves Latest backwards, so merging a version bump is the release | yes |
| Public repo CI | Every job in `check.yml` runs on `ubuntu-24.04`, free for public repos, and tools come from pinned downloads with a checksum check; a public repo never uses runners of its own or actions from a private repo | yes |
| Private repo CI | Keeps the runner picker, whose budget guard stops hosted jobs near the monthly credit; the checker can't tell a private repo from a public one, so a hosted-only private repo is caught in review | review |
| Merge gate | The release script requires the template's check jobs to pass on the release commit (`check`, plus `secrets` on hosted CI); a profile's workflow file may set its own list, which has to include `check`, and every name in it has to be a job some workflow runs | yes |
| Scan text | No shipped text file outside the server's bundle and source names credentials, CI secrets, your own CI runners, unpinned package launchers, SSH key paths, OS credential stores, or a download-and-run install, since Claude's plugin scan may then mark the plugin Caution; CI lines like these come from the server's code, and a plugin whose job is that text lists its files under `scanTextAllow` in `.agentskills.json` and says what it does with them in the README | advisory |
