# Using Agentskills

## Defaults and project settings

The installed server's `get_settings` tool reads the saved owner, naming, marketplace, CI, licence, brand, house style and voice defaults. `save_settings` writes them to `$XDG_CONFIG_HOME/agentskills/settings.json` or `~/.config/agentskills/settings.json`. The first setup asks for missing answers. Later edits can change one field at a time.

| Setting | Default |
| --- | --- |
| GitHub owner and author | Asked |
| Plugin-id prefix | None |
| Marketplace | The plugin's own repository |
| Licence | MIT |
| CI | GitHub-hosted Linux |
| Brand colour | `#3B82F6` |

The repo stores its choices in `.agentskills.json`. Use a named `sidecut` profile only when you want the studio's own conventions. Generic scaffolds must not depend on that profile.

## Local tools

| Tool | Boundary |
| --- | --- |
| `get_settings`, `get_house_style`, `get_patterns` | Read saved defaults and guidance. |
| `save_settings` | Writes the settings file. |
| `check_plugin` | Reads the requested repo; may build its server and start it with a reduced environment to inspect its tools. |
| `scaffold_plugin`, `add_skill` | Write requested scaffold or skill files; the scaffold refuses a non-empty target folder. |

The checker's reduced environment is not a sandbox. Only check a repository you trust.

## Usage records

The hook records local skill usage in `~/.sidecut/skill-log.jsonl`. Newer records include time, plugin, skill, host, version and detection method. Set `SIDECUT_SKILL_LOG=0` or `DO_NOT_TRACK=1` to disable it; it is also off in CI. Codex hooks require host trust. Use `agentskills-show-usage` to inspect the records.

## Network and evals

The bundled Agentskills MCP server is local. Plugins it scaffolds can instead connect to a local or public HTTP endpoint. Dependency installation, syncing dependencies, model-backed evals, hosted MCP checks and publishing may contact remote services. Use `sidecut-eval --help` to distinguish the free stand-in checks from explicitly selected live agent runs. The free runner requires one good and one bad result per selected case, each with every expected tool grader. Missing, repeated and unexpected results stop the run. A passing stand-in check only verifies the grader, not the agent's behaviour.

## References

- [House style](../plugins/sidecut-agentskills/references/house-style.md)
- [Patterns](../plugins/sidecut-agentskills/references/patterns.md)
- [Releasing](../RELEASING.md)
