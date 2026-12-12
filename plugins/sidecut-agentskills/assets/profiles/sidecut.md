## Sidecut profile

These rules apply only to repos made with the `sidecut` profile, Sidecut Studio's own setup. They add to the house style; anyone else can ignore this section.

| Setting | Value |
| --- | --- |
| Owner | `SidecutStudio` |
| Author | Sidecut Studio, `https://sidecut.dev` |
| Prefix | `sidecut-` |
| Marketplace | `SidecutStudio/sidecut-plugins`, private |
| CI mode | `sidecut`: the runner picker from `SidecutStudio/sidecut-ops` |
| Brand color | `#FF6B00` |
| Workflow | `solo`: Sidecut Solo |

A repo with no answers file whose manifest points at a `SidecutStudio` repo is checked with this profile.

### Sidecut Solo

| Item | Rule | Checked |
| --- | --- | --- |
| `.solo/config.toml` | Written from Solo's commented template with Sidecut Home's Solo baseline (template version, squash merges, review tiers, Conventional Commits, plans folder, issue tracker, the repo's own pack and the house rules); `required_checks` is the merge gate and includes the CI job and the pull request title check; the release script reads it, skipping the title check, which runs only on pull requests. `SOLO_TEMPLATE` (advisory) reports a file whose template version line is behind the template's. `.solo/*.local.toml` is ignored. A repo still on `solo-workflow.toml` (Solo before 0.49.0) is read the same for one release and reported as `SOLO_LEGACY` until `solo config --migrate` moves it; an old file left beside `.solo/config.toml` is reported too. A repo on `.solo/` whose workflows pin the shared `publish-plugin.yml` before v2.28.0 fails `SOLO_RELEASE_PIN`, since that release script reads only `solo-workflow.toml`: move the pin before migrating | yes |
| House-rules pack | Settings pin Sidecut Home's `house-rules` pack under `[[packs]]` (a git `source` naming SidecutStudio/sidecut-home with `ref` a Home tag at or after the one the profile names and `path = "plugins/sidecut-home/assets/packs"` with `pack = "house-rules"` or none, or `path` ending in `/house-rules`; or a folder `source` in a Home checkout, read as it is); a public repo pins it in `.solo/config.local.toml` or `~/.config/solo/preferences.toml` only, so the private source isn't published, and its CI shows the advisory. `SOLO_PACKS` reports a repo that doesn't, or pins an older tag, a prerelease or a commit; `SOLO_PACKS_PUBLIC` a public repo whose committed settings pin it | advisory |
| Packs | `solo packs` lists the rules a repo follows and the ones a change touches; plans cite them as `(pack: <id>, <path>)` and reviews check diffs against them | review |
| AGENTS.md | Ends with the Sidecut Solo markers around Solo's block, word for word, naming the settings file the repo keeps (`SHAPE_SOLO`). The generator and Solo project setup write the same block; `sidecut-sync --fix` writes it over empty markers or old wording. The markdown rules skip the text between the markers | yes |
| Merge rule copies | An instruction file points to `.solo/config.toml` as the merge gate and doesn't restate the merge method, when a check counts as passed, or which states aren't passes, which the settings and the house-rules pack own (`AGENTS_GATE_COPY`) | advisory |
| Studio docs | `pair-board.md` and Solo's context packs under `docs/context-packs/` sit beside the kind's doc set and aren't stray docs | yes |
| Merging | Ask `solo` to deliver the change once the required checks pass on the latest commit | review |
| Review level | Use the level Solo recommends for code review and `review_model` from the Solo settings | review |

### CI

| Item | Rule | Checked |
| --- | --- | --- |
| Private repo | `check.yml` copies the runner-picker pattern from sidecut-ops, whose budget guard stops hosted jobs near the monthly credit | yes |
| Tools | Pinned builds and checksums come from sidecut-ops' `tools.json`; its `setup-ci-tools` action runs on Bun | yes |
| Public repo | Every job on `ubuntu-24.04`, with no sidecut-ops action | yes |

### Marketplace

`sidecut-plugins` is private, so it bundles a copy of each plugin folder for Sidecut Studio's own installs: a release tag for a plugin in its own repo, or one merge commit of `main` for a plugin inside a product repo. Its own README and scripts say how to bundle, check and merge a new version; never edit a bundled copy by hand. A public repo still installs from its own marketplace files, and no public install step names `sidecut-plugins`. A rename is searched for in both of its marketplace files as well as the other repos.

### Fleet

The repo index and the map of who owns each shared fact live in Sidecut Home, in `plugins/sidecut-home/assets/fleet/repos.toml` and `owners.toml` (`server/data/` before Home's move to the plugin layout). The checker reads them from a `sidecut-home` checkout beside the checked repo, or from `SIDECUT_HOME`, and reads each owner's file from that owner's checkout in the same folder, or from `SIDECUT_REPOS`. Where the checkouts aren't there, as in CI, it says which checks it skipped; the pre-push guard and Home's fleet sweep run them on the owner's Mac.

| Item | Rule | Checked |
| --- | --- | --- |
| Kind | A repo's kind is its `kind` in `repos.toml` unless `package.json` declares one | yes |
| Owned facts | `runners`, `ports`, `plugin-pins`, `ci-actions` and `merge-gate` from `owners.toml` are spotted in Markdown; the others are documents, linked rather than copied | yes |
| Retired names | The old studio name and the retired delivery tools, listed with what replaces each in `SIDECUT_RETIRED` in `sidecut-profile.ts`; runtime identifiers that still carry an old name stay until everything that uses them moves together | yes |
| Solo block | The block in `sidecut-profile.ts`, which Solo's own agents-section reference writes word for word | yes |
| Outside links | A link in Markdown, a template or YAML outside the profile's owner points only at the hosts' docs and specs, MCP, JSON Schema, or the docs and releases of a tool the template configures (`SIDECUT_LINK_ALLOW` in `sidecut-profile.ts`). A pattern taken from another project is written as the repo's own rule, so its source isn't linked. A repo allows another domain under `sidecut.links` in `package.json`, with its reason (`LINK_OUTSIDE`) | yes |
