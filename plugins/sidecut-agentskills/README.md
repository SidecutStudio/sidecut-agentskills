# Sidecut Agentskills

A plugin and toolkit for creating, checking, and maintaining plugins for your coding agents.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/SidecutStudio/sidecut-agentskills/main/plugins/sidecut-agentskills/assets/readme/cover-dark.png">
  <img alt="Sidecut Agentskills: create, check, sync and publish. One standard, three native hosts." src="https://raw.githubusercontent.com/SidecutStudio/sidecut-agentskills/main/plugins/sidecut-agentskills/assets/readme/cover-light.png">
</picture>

[Install](#install) · [Make a plugin](#make-a-plugin) · [Skills](#skills) · [Commands](#commands) · [Releases](https://github.com/SidecutStudio/sidecut-agentskills/releases)

When a useful skill grows into a plugin, you have more than a prompt to maintain. It needs to install in each agent, pass its tests, and stay consistent across releases. Agentskills gives you a working starting point and checks that the pieces still fit together as you change them.

Use it inside Claude Code, Codex, or Antigravity. The installed toolkit works on local project files. Connecting remote tools and publishing use your existing account permissions.

## Install

You'll need Node.js 24.2 or newer, npm, and Git for developing a plugin. Use the GitHub CLI (`gh`) signed in when publishing through GitHub.

<details open>
<summary><b>Claude Code</b></summary>

```text
/plugin marketplace add SidecutStudio/sidecut-agentskills
/plugin install sidecut-agentskills@sidecut-agentskills
```

</details>

<details>
<summary><b>Codex</b></summary>

```bash
codex plugin marketplace add SidecutStudio/sidecut-agentskills
codex plugin add sidecut-agentskills@sidecut-agentskills
```

</details>

<details>
<summary><b>Antigravity</b></summary>

```bash
git clone https://github.com/SidecutStudio/sidecut-agentskills
agy plugin install ./sidecut-agentskills/plugins/sidecut-agentskills
```

</details>

## Make a plugin

Open your coding agent and describe a tool you wish you had:

```text
Make a plugin that checks my release checklist before I publish.
```

Agentskills asks for your owner, naming, marketplace, and other project defaults once. It scaffolds the plugin's manifests, first skill, tests, and release workflow. Choose where MCP tools need to run before building the server. The new folder is yours; the scaffold refuses to overwrite existing files.

| Step | What you get |
| --- | --- |
| Create | A plugin repo with the host manifests and project checks wired up. |
| Check | Findings with a rule code, file, line when available, and a suggested fix. |
| Sync | Shared files and tool versions reconciled from the repo's pinned release. |
| Publish | A consistent version, changelog, package, and marketplace handoff. |

If you already have a plugin, start there instead:

```text
Review this plugin against my house style. Don't edit anything yet.
Bring my old deployment plugin into the standard without losing behaviour.
Write a skill that runs when I ask for a release readiness review.
```

The toolkit supports standalone plugin repos as well as plugins inside an app or service. It does not replace the application's framework or package manager.

## Commands

In a repo that pins Agentskills as a dependency, run the local tools rather than downloading a new version on each check.

| Command | What it does |
| --- | --- |
| `npm exec --no -- sidecut-check` | Check repo and plugin contracts; report blockers and advisories. |
| `npm exec --no -- sidecut-sync` | Apply shared templates and pinned tool versions. |
| `npm exec --no -- sidecut-sync --fix` | Apply supported safe repairs as well. |
| `npm exec --no -- sidecut-eval -- --help` | See the eval runner's modes and options. |
| `npm exec --no -- sidecut-icon blocks` | Draw a plugin icon using the configured brand colour. |
| `npm exec --no -- sidecut-version 1.2.3` | Set a chosen release version across the package and manifests. |

`sidecut-eval` without paid-run flags checks that the eval graders accept a good stand-in and reject a bad one, with no model calls. An explicit `--auth login` or `--auth api-key` adds actual agent runs; those use plan limits or billed tokens. See `--help` before running them. Stand-in checks do not prove that a live agent follows a skill.

## Skills

Choose a skill or describe the work and let [agentskills](https://github.com/SidecutStudio/sidecut-agentskills/blob/main/docs/skills/agentskills.md) route it.

| When you need to… | Reach for |
| --- | --- |
| Start a plugin | [agentskills-create](https://github.com/SidecutStudio/sidecut-agentskills/blob/main/docs/skills/agentskills-create.md) |
| Add instructions | [agentskills-write-skill](https://github.com/SidecutStudio/sidecut-agentskills/blob/main/docs/skills/agentskills-write-skill.md) |
| Add or connect tools | [agentskills-build-server](https://github.com/SidecutStudio/sidecut-agentskills/blob/main/docs/skills/agentskills-build-server.md) |
| Add hooks or CI | [agentskills-add-automation](https://github.com/SidecutStudio/sidecut-agentskills/blob/main/docs/skills/agentskills-add-automation.md) |
| Audit or rebuild a plugin | [agentskills-review](https://github.com/SidecutStudio/sidecut-agentskills/blob/main/docs/skills/agentskills-review.md), [agentskills-rebuild](https://github.com/SidecutStudio/sidecut-agentskills/blob/main/docs/skills/agentskills-rebuild.md) |
| Release a version | [agentskills-publish](https://github.com/SidecutStudio/sidecut-agentskills/blob/main/docs/skills/agentskills-publish.md) |
| Inspect local skill usage | [agentskills-show-usage](https://github.com/SidecutStudio/sidecut-agentskills/blob/main/docs/skills/agentskills-show-usage.md) |

## Choose where your tools run

The skill authoring and release standard is shared. The MCP server doesn't have to live in the same place for every plugin.

| Placement | Use when |
| --- | --- |
| Local stdio | Tools need access to the user's machine or local files. |
| Localhost HTTP | Several hosts on one machine need to share a running process or its state. |
| Public hosted HTTP | People or cloud hosts need to connect from outside the machine. |

A hosted plugin can point to an existing endpoint instead of bundling a local server. Authentication and a successful tool call must be checked in each intended host; a working endpoint alone is not an install test.

## Settings

The first setup saves your defaults in `~/.config/agentskills/settings.json` (or under `XDG_CONFIG_HOME`). Repos record their chosen settings in `.agentskills.json`, so check and sync use the same decisions. The generic template works for your own GitHub owner. Sidecut Studio's conventions are an optional named profile.

[House style](https://github.com/SidecutStudio/sidecut-agentskills/blob/main/plugins/sidecut-agentskills/references/house-style.md) · [Why the rules exist](https://github.com/SidecutStudio/sidecut-agentskills/blob/main/plugins/sidecut-agentskills/references/patterns.md) · [Settings and privacy](https://github.com/SidecutStudio/sidecut-agentskills/blob/main/docs/usage.md)

## Where Agentskills runs

Agentskills itself bundles a local MCP server. Its scaffolding tools write the requested project or skill files, including starter eval cases when the repository owns them. Its settings tool writes the saved settings file. Its checker can build and execute a repo's server in a temporary directory, so run it on code you trust. Network use depends on the operation, including dependency installation, sync, live evals, hosted MCP verification, and publishing. The local usage log can be disabled with `SIDECUT_SKILL_LOG=0` or `DO_NOT_TRACK=1`.

### Windows

Agentskills runs on native Windows in Claude Code (desktop app or CLI) and Codex, without WSL. Its full check runs there too: the Windows workflow, started by hand, runs it on GitHub-hosted Windows. Its MCP server and hooks run on Node.js. The plugins it makes start the same way, and `check_plugin` fails a plugin that starts its server through `sh` or cuts a launcher's path at `/`, the two ways a plugin most often breaks on Windows. The repo commands (`npm run check`, `sidecut-sync`, `sidecut-eval`) need Git for Windows, as any git repo does.

## Develop

See [AGENTS.md](https://github.com/SidecutStudio/sidecut-agentskills/blob/main/AGENTS.md) for commands and [RELEASING.md](https://github.com/SidecutStudio/sidecut-agentskills/blob/main/RELEASING.md) for the release process. Run `npm ci` then `npm run check` in a clone.

## License

MIT. See [LICENSE](LICENSE).

Built by Sidecut Studio.
