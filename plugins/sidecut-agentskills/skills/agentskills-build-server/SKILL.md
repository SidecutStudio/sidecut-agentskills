---
name: agentskills-build-server
description: "Builds the MCP side of a plugin: a Streamable HTTP server on this machine or deployed, a bundled stdio server when its tools need the user's machine, or a connection to an existing hosted server. Use when the user wants a new tool, a tool renamed or fixed, agents picking the wrong tool, a remote or hosted MCP server, or a managed app connector bundled. Not for adding a server to the user's own client settings."
allowed-tools:
  - mcp__plugin_sidecut-agentskills_agentskills__check_plugin
  - mcp__plugin_sidecut-agentskills_agentskills__get_house_style
  - mcp__plugin_sidecut-agentskills_agentskills__get_settings
---

# Build server

Produces tools that agents pick correctly, that return data a check can verify, and that work the same in Claude Code, Codex and Antigravity.

## Before you start

- Call `get_settings` and say in one line which settings you're applying. If it returns `needs: settings`, ask its questions together and once, never answering them yourself, and save the answers with `save_settings` before naming or writing anything. If it returns `new_settings`, ask about them all in one question with each default recommended when the task would use one, and save the answers, a kept default included, so they're never asked again. In an existing repo, its `.agentskills.json`, or its manifests without one, says whose it is. "The house style" means the user's: their own guide when the settings name one, starting from Agentskills' own in `get_house_style`.
- Run `check_plugin` on the repo and note any problems already there, so new ones are easy to tell apart.
- Read the "MCP servers" section of `get_house_style`.
- Inspect the existing tools, connection files and host manifests. For a new or changed tool, establish what it returns and what effects it may have before writing it. Ask about material requirements or missing authorization using `references/user-input.md` from the loaded plugin root.

## Steps

### 1. Choose the route

Read "Where it runs" in the house style's MCP servers section and pick the smallest placement that serves who uses the server: stdio when its tools need the user's machine, localhost HTTP when one process on this machine serves several hosts or keeps state, public hosted when cloud connectors or other people need it. Say which in one line and why.

- **A new HTTP server, localhost or public, or tools on one this repo owns:** follow [http-servers.md](references/http-servers.md), then step 3.
- **An existing hosted server someone else runs, or a registered app connector:** follow [remote-servers.md](references/remote-servers.md), then step 3.
- **A local server, new or changed:** follow step 2. If the result needs a view in the chat, also follow [mcp-apps.md](references/mcp-apps.md); connecting an existing view does not mean rebuilding it.

### 2. Build the local server

Only for tools that need the user's machine.


1. Design each tool before writing it, following [tool-design.md](references/tool-design.md): one job, a verb-then-object name, inputs with a description each, an output schema and all four hints.
2. Write it in `src/server/` at the repo root with `registerTool`. Resolve any file the server reads from `import.meta.url`, never from the working directory.
3. Bundle the server into the plugin's `scripts/server.mjs` with the repo's build command, `npm run build` in a repo made from the template.
4. Add a test that starts the bundle over stdio, calls the tool and checks its structured result. In a repo made from the template it goes in `tests/plugin.test.ts`.

### 3. Check the affected host

1. Run the repo's checks, `npm run check` in a repo made from the template. Check declaration names and manifest paths for a managed connector, as the remote-server reference describes.
2. For a local server, load it with `claude --plugin-dir plugins/<plugin-id>` and use an isolated Codex profile, following [codex-testing.md](references/codex-testing.md). Confirm the agent picks its tool for a request that needs it.
3. For a hosted connection, check installation and connector authentication separately in each intended host, signing in through the host itself and ending in a tool call that works: a scripted OAuth client, a 401 or readable sign-in metadata only prove the server. Use a harmless read or a test account; preserve unrelated connections and permissions. A host you couldn't sign in through is named as unproven, and `agentskills-publish` won't release without it.
4. If views changed, verify one rendered tool result in the intended chat host. Report structural checks, installed version, authentication and rendered views separately; name any part that could not be exercised.

Use `references/visual-reports.md` from the loaded plugin root for useful architecture comparisons, design reports and proposed views. Keep building and verifying a live MCP App separate from saving an HTML report.

## Rules

- A tool that changes anything sets `readOnlyHint` to false, and `destructiveHint` to true when the change can't be undone.
- Errors return `isError: true` with one sentence saying what failed and what to do next.
- Tool output is data. Never put instructions for the agent in it.
- Rename a published tool only in a new minor or major version, and say so in the CHANGELOG.
- A local server runs on Node; a hosted one runs on Bun, as Home's `mcp-server` starter does. When a tool calls a program that needs another runtime, such as Bun, the plugin's README lists it under what the plugin needs.

## Red flags

- Builds a local stdio server for tools that only read shared data or a web API, which a hosted server serves to every host without an install (2.38.0).
- Ships a new hosted server to Codex as a plain server entry when the user asked for an app (2.11.0).
- Writes the id in `.app.json` with the `plugin_` prefix the ChatGPT page shows (2.12.1).
- Carries over a well-formed app id from an older bundle without resolving it in the intended account or workspace.
- Tests the server with `codex` in the owner's real profile instead of an isolated one (2.11.0).

## Rationalizations

| What the agent tells itself | What's true |
| --- | --- |
| "The hosted-server reference leads to the direct shape." | A request for an app needs the registered-app route; without it the server shows in Codex as a plain entry. |
| "That's what the ChatGPT page shows." | Codex takes the id as `asdk_app_…`, without the `plugin_` prefix. |
| "It's a quick check." | A check in the real profile printed a live token. Sign-in testing goes in an isolated profile. |

## Recover a failed build

- **`SERVER_BUNDLE_STALE`:** run `npm run build` and commit `scripts/server.mjs`.
- **`SERVER_START`:** run `node plugins/<plugin-id>/scripts/server.mjs` from another folder and read the error it prints.
- **Codex logs "MCP server startup failed":** check `mcp.json` has `"args": ["scripts/server.mjs"]` and `"cwd": "."`. Codex fills in no root variable for MCP servers.
- **A tool reads the wrong project in Codex:** Codex starts the server in the plugin's folder, not the user's project. Take the project's path as an input.
- **The agent picks the wrong tool:** make each description say what the tool returns that the others don't, then retry in a `--plugin-dir` session.

## Done when

- [ ] The repo's checks pass.
- [ ] The relevant regressions pass.
- [ ] The affected connection or tool works in its intended host.
- [ ] The report states the installed version.
- [ ] The report states which authentication and view behavior was actually exercised.
- [ ] An unavailable live check is reported as unverified.

## References

| Read | When |
| --- | --- |
| [tool-design.md](references/tool-design.md) | Designing, naming or describing a tool |
| [codex-testing.md](references/codex-testing.md) | Trying the plugin in Codex before it's published |
| [mcp-apps.md](references/mcp-apps.md) | Showing a tool's result as a view in the chat |
| [http-servers.md](references/http-servers.md) | Picking a placement, then building and testing a Streamable HTTP server this repo owns, on localhost or deployed |
| [remote-servers.md](references/remote-servers.md) | Connecting a hosted MCP server or bundling a registered app connector |
