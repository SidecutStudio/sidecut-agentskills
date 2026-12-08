# Sidecut Agentskills

Builds, checks, and keeps agent plugins in step across Claude Code, Codex, and Antigravity.

Ask your agent for a new plugin and it scaffolds a working repo with tests, checks, and automated releases on the first commit. When you add a skill or change a rule, one checker points at every break with its file, line, and fix. One sync command keeps shared files and tool versions aligned across every repo you maintain.

It works for standalone plugin repos and for plugins that live beside an app or service, without forcing a new toolkit on the rest of your project.

## Install

In Claude Code, add this repo's marketplace, then install the plugin:

```text
/plugin marketplace add SidecutStudio/sidecut-agentskills
/plugin install sidecut-agentskills@sidecut-agentskills
```

In Codex, run:

```bash
codex plugin marketplace add SidecutStudio/sidecut-agentskills
codex plugin add sidecut-agentskills@sidecut-agentskills
```

In Antigravity, install the plugin folder from a clone:

```bash
git clone https://github.com/SidecutStudio/sidecut-agentskills
agy plugin install ./sidecut-agentskills/plugins/sidecut-agentskills
```

## Use

- "Make me a plugin that keeps my release checklist and runs it before every tag."
- "Is my notes plugin ready to publish?"
- "Bring my old deploy plugin up to the Agentskills template without losing anything."

The repos it creates run four commands from this package:

- `npm exec --no -- sidecut-check` checks a repo against the house style.
- `npm exec --no -- sidecut-sync` applies the shared files and tool versions from the pinned release (`--fix` applies safe fixes automatically).
- `sidecut-icon` draws a plugin icon in your brand color.
- `sidecut-version` syncs the version across manifests and changelogs.

A repo that ships its plugin beside other work gets the plugin files, eval script, and marked sync blocks while keeping its own toolkit. `sidecut-check` works on any repo kind (plugin, app, marketplace, ops, site, or data), catching broken links, retired names, dated notes, dead files, and unsynced copies. Sync also keeps the Antigravity manifests and hook configs aligned with Claude Code and Codex so every plugin installs cleanly on all three hosts. Repos without `sidecut-check` can verify copied evals with `npm exec --no -- sidecut-evals-stamp`.

## What it does

| Skill | Does |
| --- | --- |
| [`agentskills`](https://github.com/SidecutStudio/sidecut-agentskills/blob/main/docs/skills/agentskills.md) | Routes a request about plugins, skills, MCP servers or plugin repos to the right Agentskills skill. |
| [`agentskills-add-automation`](https://github.com/SidecutStudio/sidecut-agentskills/blob/main/docs/skills/agentskills-add-automation.md) | Designs what a plugin does on its own: hooks that run at set moments, subagents it hands work to, and the CI jobs that check it. |
| [`agentskills-build-server`](https://github.com/SidecutStudio/sidecut-agentskills/blob/main/docs/skills/agentskills-build-server.md) | Builds the MCP side of a plugin: a Streamable HTTP server on this machine or deployed, a bundled stdio server when its tools need the user's machine, or a connection to an existing hosted server. |
| [`agentskills-create`](https://github.com/SidecutStudio/sidecut-agentskills/blob/main/docs/skills/agentskills-create.md) | Creates a new plugin repo from the Agentskills template, with Claude Code and Codex manifests, an MCP server (stdio, on this machine over HTTP, or deployed) and a first skill. |
| [`agentskills-publish`](https://github.com/SidecutStudio/sidecut-agentskills/blob/main/docs/skills/agentskills-publish.md) | Publishes a new version of a plugin through its marketplace, with the version, CHANGELOG and both listings in step. |
| [`agentskills-rebuild`](https://github.com/SidecutStudio/sidecut-agentskills/blob/main/docs/skills/agentskills-rebuild.md) | Rebuilds an existing plugin repo so it follows the house style, keeping everything it does and proving nothing was lost. |
| [`agentskills-review`](https://github.com/SidecutStudio/sidecut-agentskills/blob/main/docs/skills/agentskills-review.md) | Reviews a plugin repo against the house style, listing what breaks it most serious first without changing anything. |
| [`agentskills-show-usage`](https://github.com/SidecutStudio/sidecut-agentskills/blob/main/docs/skills/agentskills-show-usage.md) | Shows which plugin skills ran in Claude Code and Codex, from the local skill log. |
| [`agentskills-write-skill`](https://github.com/SidecutStudio/sidecut-agentskills/blob/main/docs/skills/agentskills-write-skill.md) | Writes one skill for a plugin, new or rewritten, that triggers on the right requests and follows the house style. |

The bundled MCP server lets your agent read and save defaults (`get_settings`, `save_settings`), look up the house style and patterns (`get_house_style`, `get_patterns`), audit a repo (`check_plugin`), and scaffold new plugins or skills (`scaffold_plugin`, `add_skill`).

## Settings

| Variable | Default | Meaning |
| --- | --- | --- |
| `SIDECUT_SKILL_LOG` | on | Set to `0` to turn off the local usage log described under Privacy |

Before it names or makes anything for the first time, Agentskills asks who your plugins belong to, all in one go, and saves your answers to `~/.config/agentskills/settings.json`. Edit that file, or ask your agent to change a setting, whenever you like. Every skill reads it from then on and says which settings it's applying.

| Setting | Default |
| --- | --- |
| GitHub owner and author | Asked |
| Plugin-id prefix, such as `acme-` | None |
| Marketplace | The plugin's own repo, so anyone can install it from GitHub |
| Licence | MIT |
| CI | GitHub-hosted `ubuntu-24.04` |
| House style and voice | Agentskills' own, adapted, or your own guide |
| Brand color | `#3B82F6` |

Each new repo records its answers in `.agentskills.json`, which the checker and sync read. Its marked blocks, keep list and usage log go under `agentskills`. Sidecut Studio's own values live in one optional profile, `sidecut`, that nothing uses unless you name it.

In Codex, the usage log is a plugin hook, and Codex runs plugin hooks only after you trust them. Codex asks again whenever a hook changes.

## Privacy

Nothing in the plugin makes network calls or sends data anywhere. What it runs on your machine:

| Part | Runs | Reads and writes |
| --- | --- | --- |
| MCP server | `node` runs `plugins/sidecut-agentskills/scripts/server.mjs` locally | `get_settings`, `get_house_style`, `get_patterns` and `check_plugin` only read. `save_settings` writes only your settings file. `scaffold_plugin` and `add_skill` write files only into the folder you name, and refuse one that already has files |
| `check_plugin` | Read-only `git` commands in the repo you name, then that repo's own `esbuild` to build its server into a temporary folder, then that server, started with only `PATH`, `HOME`, temp and locale variables so it sees no tokens | Reads the repo; deletes the temporary folder after |
| Usage log hook | `node` runs `hooks/post-tool-use-skill-log.mjs` after a skill runs | Adds one line to `~/.sidecut/skill-log.jsonl` |

The usage log is on unless you set `SIDECUT_SKILL_LOG=0`, and never runs when `DO_NOT_TRACK=1` is set or in CI. Each line has the fields `time`, `plugin`, `skill` and `host`.

## Develop

The commands are in `AGENTS.md` at the root of the repo.

## License

MIT. See [LICENSE](LICENSE).
