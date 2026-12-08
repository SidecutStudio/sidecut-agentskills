# sidecut-agentskills

This repo ships the Sidecut Agentskills plugin, the template every Sidecut plugin repo starts from, and `sidecut-check`, the house-style checker those repos run. It follows its own house style, which `npm run style` checks.

## Read this when

| You're working on | Read |
| --- | --- |
| What the plugin does, installing it | [README.md](README.md) |
| Where to start changing this repo | [context.md](docs/context.md) |
| Settings, boundaries, and usage | [usage.md](docs/usage.md) |
| Agentskills' vocabulary, lifecycles, and repo-owned rules | [domain.md](docs/domain.md) and [context packs](docs/context-packs/README.md) |
| A house-style rule or a repo kind's doc set | [house-style.md](plugins/sidecut-agentskills/references/house-style.md) |
| Why a rule exists | [patterns.md](plugins/sidecut-agentskills/references/patterns.md) |
| Versioning, releasing, the marketplace handoff | [RELEASING.md](RELEASING.md) |
| What changed in each version | [CHANGELOG.md](CHANGELOG.md) |

## Commands

| Command | Does |
| --- | --- |
| `npm run build` | Bundles the MCP server from `src/server/` into `plugins/sidecut-agentskills/scripts/server.mjs`, writes its bundled licences, and builds the `bin/` CLIs (`node scripts/build-cli.ts`) |
| `npm run check` | Runs everything CI runs: Biome, types, the house-style checker, tests and the stale-bundle check |
| `npm run fix` | Formats and fixes what Biome can |
| `npm run icon` | Draws a plugin icon in the Sidecut style from a Lucide icon name, for example `npm run icon blocks`; other repos run it as `npm exec --no -- sidecut-icon` |
| `npm run new` | Creates a new plugin repo from the template, for example `npm run new plugin sidecut-notes --description ... --long-description ... --keywords a,b,c` |
| `npm run style` | Checks this repo against the house style |
| `npm run eval` | Runs behavioural evals with Claude Code (explicit, may use model credits) |
| `npm run test` | Runs the tests, including one that breaks each checker rule on purpose |

## Layout

```text
bin/                     built CLI entrypoints (check.mjs, evals-stamp.mjs, icon.mjs, sync.mjs, version.mjs) and evals-hash.mjs, the stamp hash sidecut-evals imports
src/server/              MCP server, generator (scaffold.ts) and checker (check/), bundled into the plugin's scripts/server.mjs
plugins/sidecut-agentskills/
  references/              house style, patterns, the shared guides and the reviewer subagent's prompt
  assets/                  the templates the generator copies, profiles, the report kit and eval examples
  scripts/                 the bundled server and its licences, generated
  skills/                  the plugin's skills
scripts/                   new.ts, check.ts, sync.ts, build-server.ts, build-cli.ts, icon.ts, version.ts, eval.mjs and release.ts
evals/                     development-only trigger and near-miss cases
tests/                     checker and template tests
```

## Rules

- Keep the README centred on the reader's first useful task. Keep the installed copy byte-identical, link detailed guidance rather than repeating it, and check the source before making claims about hosts, permissions, or costs.
- README artwork follows the Builder palette in the shared Sidecut design system; keep light and dark exports in the plugin assets and verify both against the copy.
- Do not repeat a completed check on an unchanged commit solely to duplicate CI evidence. Keep the exact-head merge gate; run affected checks locally and the complete suite when changed package content or broader behaviour needs coverage.

<!-- sidecut:start house-style -->
- Run `npm run build` after changing anything in `src/server/`, and commit what it writes.
- Any change under `plugins/` bumps the version in both manifests and `package.json` and adds a CHANGELOG entry.
- Blocks marked `sidecut:start` and the files sidecut-agentskills owns come from its templates. Change them there, then run `npm exec --no -- sidecut-sync` here; list a deliberate difference under `sidecut.keep` in `package.json` with the reason.
- A bundled registered connector uses `.app.json` and the Codex manifest's `apps` field; any direct MCP fallback uses the same declaration name and stays remote. Verify the connector id and endpoint from its registration.
<!-- sidecut:end house-style -->

- The house style lives in `plugins/sidecut-agentskills/references/house-style.md`. Change a rule there, in the checker and in the templates together, and add a test to `tests/check.test.ts` for any rule the checker enforces.
- A freshly generated repo has to pass its own `npm run check`; `tests/check.test.ts` proves it on every run.
- Other repos depend on this one by tag for `sidecut-check`, so a change to a checker rule is a new version.
- For versioning, release verification and marketplace handoff, follow [RELEASING.md](RELEASING.md).

## Decisions

- The base rules work for a stranger with their own setup; anything only Sidecut Studio uses lives in the `sidecut` profile.
- Exact rules block a merge; heuristic rules are advisories until a sweep of every repo shows none left.
- The checker passes offline, and says which checks it skipped when another repo's files aren't on disk.

<!-- solo-workflow:start -->
## Sidecut Solo

Follow `.solo/config.toml`. Use the relevant Solo skill, or `solo` to route the request.
<!-- solo-workflow:end -->
