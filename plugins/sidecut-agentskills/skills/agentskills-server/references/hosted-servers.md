# Hosted servers

Read this when a plugin needs a new hosted MCP server, or new tools on a hosted server its own repo owns. The server is a deployed app that speaks Streamable HTTP; the plugin only carries its URL.

## When a server is hosted

Hosted is the default. Keep a server local only when a tool reads or changes the user's machine: their files, Git or `gh`, a local app, or the project open in the session. A hosted server can't see any of those. Docs, shared data and web APIs belong on a hosted server: every host reaches it by URL, nothing runs on the user's machine, and a fix reaches everyone on deploy, with no plugin release.

A plugin can carry both: a local server for machine work and a hosted one for shared data, under different keys.

## The transport

Streamable HTTP at MCP revision [2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http):

- One endpoint path, `/mcp`, that takes POST. Each JSON-RPC message is its own POST.
- A request is answered with one JSON body, or an SSE stream for that request alone when the tool sends progress first. SSE replies carry `X-Accel-Buffering: no`.
- No sessions and no GET stream: ignore `Mcp-Session-Id`, and answer GET and DELETE with 405 and `Allow: POST`.
- A tool that needs input from the user or the model returns an input request in its result, and the client calls again with the answer. Servers never send their own requests.
- Check `Origin` on every request and answer a foreign one with 403. Hosts such as Claude Code and Codex send none.
- `MCP-Protocol-Version`, `Mcp-Method` and `Mcp-Name` must match the body; a mismatch is 400 with JSON-RPC error `-32020`.
- Never the HTTP+SSE transport from 2024-11-05, which is deprecated.

`createMcpHandler` from `@modelcontextprotocol/server` does the protocol part: it builds a fresh server per request from one factory, serves 2026-07-28 and still answers 2025-era clients without sessions. It does no Origin or token checks, so put those in front of it.

## Build it

1. Start the app from Home's `mcp-server` starter with `create_project`: TanStack Start on Bun, the endpoint as the server route `src/routes/mcp.ts`, Nitro building for Vercel. It goes in its own repo, or in an `app/` folder of the plugin repo listed under `sidecut.keep` with its reason.
2. Design each tool with [tool-design.md](tool-design.md), the same as for a local one. Register it in the factory in `src/mcp/server.ts`, with an output schema and all four hints. A tool that calls another web service sets `openWorldHint: true`.
3. Give the server a `get_status` tool that returns its name and version, so the plugin's `<key>-status` skill works unchanged.
4. Keep only what a request needs. A short in-memory cache of fetched pages is fine; a copy of upstream docs or data committed to the repo is the drift a hosted server is meant to avoid.
5. Read secrets from the host's environment, never from the repo. A server that acts for a user signs them in with OAuth through the host; the [Claude connector authentication guide](https://claude.com/docs/connectors/building/authentication) lists the clients to accept.

## Test it

- The app's tests start the built server with Bun on `127.0.0.1` and drive `/mcp` with `@modelcontextprotocol/client` over Streamable HTTP: list the tools, call each one and check its structured result.
- Raw `fetch` checks prove 405 on GET and DELETE, 403 on a foreign Origin and 400 with `-32020` on a header that disagrees with the body.
- A tool that reads a live upstream gets a test behind an environment flag, run by a scheduled CI job, so a change upstream shows as a red job instead of a wrong answer.

## Connect the plugin

1. Deploy the app, then put its URL in the plugin: `"type": "http"` and `"url"` under the same key in `.mcp.json` and `mcp.json`. A new plugin gets this from `scaffold_plugin` with `hostedUrl`.
2. A plugin with no local server has no `src/server/` and no bundle; `npm run build` then builds only subagent profiles.
3. Check each host as step 3 of the skill says: `claude --plugin-dir plugins/<plugin-id>` and `/mcp`, then an isolated Codex profile, each ending in a tool call that works.
