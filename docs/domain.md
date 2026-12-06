# Domain model

The terms Sidecut Agentskills uses across its skills, checker CLI, sync command, and MCP server.

## Glossary

| Term | Meaning | Lives in |
| --- | --- | --- |
| **Plugin** | A shippable package under `plugins/<id>/` with manifests for Claude Code (`plugins/<id>/.claude-plugin/plugin.json`), Codex (`plugins/<id>/.codex-plugin/plugin.json`), and Antigravity (`plugins/<id>/.antigravity-plugin/plugin.json`), plus skills, references, hooks, and an optional bundled MCP server. | `src/server/check/plugin/plugin.ts`, `src/server/antigravity.ts` |
| **Skill** | A folder under `plugins/<id>/skills/<name>/` holding `SKILL.md` (routing frontmatter + steps), `agents/openai.yaml`, and optional `references/` or `scripts/`. | `src/server/check/plugin/skills.ts`, `src/server/scaffold.ts` |
| **House style** | The shared rules covering repo layout, manifests, skill structure, voice, portability, and docs checked by `sidecut-check` and `check_plugin`. | `plugins/sidecut-agentskills/references/house-style.md`, `src/server/check/` |
| **Repo kind** | The declared shape of a checked repository (`plugin`, `app`, `marketplace`, `ops`, `site`, `data`) that selects which `AGENTS.md` sections and doc rules apply. | `src/server/check/core/kinds.ts`, `src/server/check/repo/repo.ts` |
| **Finding** | One `sidecut-check` result with a rule code, file, line, severity (`block` or `advisory`), and fix instruction. | `src/server/check/core/report.ts` |
| **Keep list** | Deliberate exceptions recorded under `agentskills.keep` (or `sidecut.keep`) in `package.json` with a plain reason so the checker skips them visibly. | `src/server/check/repo/repo.ts` |
| **Sync block** | A marked region (`agentskills:start` / `sidecut:start`) or template-owned file updated by `sidecut-sync` from the pinned Agentskills release. | `src/server/check/core/sync.ts` |
| **Profile** | Owner defaults stored in `~/.config/agentskills/settings.json` and `.agentskills.json` (with an optional `sidecut` profile for Sidecut Studio repos). | `src/server/settings.ts`, `src/server/sidecut-profile.ts` |

## Lifecycles

- **Finding severity:** `block | advisory` (with deliberate exceptions reported as `kept`)
- **Repo kind:** `plugin | app | marketplace | ops | site | data`
- **Sync mode:** `check` (report drift) | `apply` (`sidecut-sync`) | `fix` (`sidecut-sync --fix`)
