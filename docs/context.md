# Repository context

Start here when changing this plugin. [AGENTS.md](../AGENTS.md) owns commands and delivery rules; the linked sources own implementation details.

| Area | Source of truth |
| --- | --- |
| Public use and settings | [README](../README.md), [usage](usage.md) |
| Domain and terminology | [Domain](domain.md) |
| Rules selected by changed files | [Context packs](context-packs/README.md) |
| Installed skills and references | [Plugin directory](../plugins/sidecut-agentskills/) |
| Package and version | [Release process](../RELEASING.md), [package.json](../package.json) |
| Authoring voice | [VOICE](../VOICE.md) |
| Checker, scaffolding, settings | [Server source](../src/server/), [house style](../plugins/sidecut-agentskills/references/house-style.md) |
| Generated CLI entrypoints | [Build script](../scripts/build-cli.ts), [bin](../bin/) |
| Verification | [Tests](../tests/), [CI](../.github/workflows/check.yml) |

Read the narrow source and relevant context pack before edits. Keep released artifacts and generated files tied to their inputs. The repo's rules are not authorization to publish or change a user's host settings.
